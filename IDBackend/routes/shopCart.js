// Website cart for live MIS products (Pinterest storefront).
//
//   GET    /api/shop/cart                      this browser's cart, priced now, + its orders
//   POST   /api/shop/cart/items                { productUuid, qty, width, height, sizeUnit, selected, print }
//   GET    /api/shop/cart/items/:cartItemUuid  one line (for the print studio)
//   PATCH  /api/shop/cart/items/:cartItemUuid  { qty, width, height, sizeUnit, selected } and/or { print }
//   DELETE /api/shop/cart/items/:cartItemUuid
//   POST   /api/shop/cart/confirm              { attemptId, name?, mobile?, notes? }
//   POST   /api/shop/customer                  { name, mobile }  attach this browser to a customer
//
// Every call needs the browser's guest token (header X-SK-Guest, from
// POST /api/platform/guest-session). See platform/shopCart.js for the rules.

import express from 'express';
import { rateLimit } from '../platform/rateLimit.js';
import { assertSafeDatabase, prefixedDb } from '../utils/collectionPrefix.mjs';
import { guestKey } from '../platform/designStore.js';
import { clientAddress } from '../platform/router.js';
import {
  CartInputError, CartNotFound, addItem, cartWhatsappText, confirmCart, ensureCartIndexes, getItem, readCart,
  registerCustomer, removeItem, updateItem,
} from '../platform/shopCart.js';

// A short, safe code for a failure, shown under the error so the cause can be
// read from a screenshot without opening the server logs. Never contains the
// error message itself (which can include database or collection names).
export function cartFailureReason(error) {
  const code = Number(error?.code);
  const text = String(error?.message || '');
  const name = String(error?.codeName || error?.name || '');
  if (error?.misCatalogue) return 'catalogue_unavailable';
  // Free and Flex Atlas clusters allow 500 collections in total.
  if (/cannot create a new collection/i.test(text)) return 'database_collection_limit';
  if (code === 8000 || /space quota/i.test(text)) return 'database_full';
  if (code === 13 || name === 'Unauthorized' || /not authorized/i.test(text)) return 'database_read_only';
  if (code === 11000) return 'duplicate_key';
  if (code === 121 || name === 'DocumentValidationFailure') return 'validation_failed';
  if (/MongoNotConnected|ServerSelection|MongoNetwork|PoolCleared|Topology/i.test(name) || /not connected/i.test(text)) return 'database_offline';
  if (/timed? ?out/i.test(text) || /Timeout/i.test(name)) return 'database_timeout';
  return /^[A-Za-z]{1,40}$/.test(name) ? 'server_' + name : 'server_error';
}

export function createShopCartRouter({ getDb: rawDb, catalog, quote, limits = {}, env = process.env }) {
  const router = express.Router();
  // Belt and braces: never touch MIS collections such as customers. In shared
  // mode every name becomes web_<name>; a non-website database is refused.
  const getDb = () => {
    const db = rawDb();
    if (!db) throw new Error('Database not connected');
    assertSafeDatabase(db.databaseName, env);
    return prefixedDb(db, env);
  };
  // Indexes speed the cart up and back its unique numbers, but a failure to
  // build them (for example an index left behind with other options) must not
  // take the whole cart down. It is logged in full and retried later.
  let indexes = null;
  let indexRetryAt = 0;
  const ensureIndexesOnce = () => {
    if (indexes || Date.now() < indexRetryAt) return;
    indexes = Promise.resolve().then(() => ensureCartIndexes(getDb())).catch((error) => {
      indexes = null;
      indexRetryAt = Date.now() + 5 * 60_000;
      console.error('Shop cart indexes not ready (cart keeps working, retry in 5 min):',
        error?.codeName || error?.code || error?.name || 'Error', String(error?.message || '').slice(0, 300));
    });
  };
  router.use((req, res, next) => { res.set('Cache-Control', 'private, no-store'); next(); });
  router.use(rateLimit({ windowMs: 60_000, max: limits.read ?? 120, key: clientAddress }));
  router.use(express.json({ limit: '16kb' }));
  router.use((req, res, next) => {
    req.guest = guestKey(req.get('x-sk-guest'));
    if (!req.guest) return res.status(401).json({ message: 'Start a browser session first.' });
    try {
      getDb();
    } catch (error) {
      console.error('Shop cart unavailable:', String(error?.message || 'Error').slice(0, 300));
      return res.status(503).json({ message: 'Cart is temporarily unavailable.' });
    }
    ensureIndexesOnce();
    // Wait for the first index build, but carry on whatever its outcome.
    return Promise.resolve(indexes).then(() => next(), () => next());
  });
  const writeLimiter = rateLimit({ windowMs: 60_000, max: limits.write ?? 40, key: clientAddress });
  const confirmLimiter = rateLimit({ windowMs: 10 * 60_000, max: limits.confirm ?? 10, key: clientAddress });

  const wrap = (fn) => (req, res) => Promise.resolve(fn(req, res)).catch((error) => {
    if (error instanceof CartInputError) return res.status(422).json({ message: error.message });
    if (error instanceof CartNotFound) return res.status(404).json({ message: error.message });
    const reason = cartFailureReason(error);
    console.error('Shop cart error:', reason, error?.name || 'Error', error?.codeName || error?.code || '', String(error?.message || '').slice(0, 300));
    return res.status(503).json({ message: 'Cart is temporarily unavailable. Please try again.', reason });
  });
  // Catalogue failures are tagged so they are not mistaken for cart database errors.
  const cartCatalog = () => Promise.resolve().then(catalog).catch((error) => {
    const tagged = error instanceof Error ? error : new Error(String(error));
    tagged.misCatalogue = true;
    throw tagged;
  });
  const ctx = (req) => ({ guest: req.guest, catalog: cartCatalog, quote });

  router.get('/cart', wrap(async (req, res) => res.json(await readCart(getDb(), ctx(req)))));
  router.post('/cart/items', writeLimiter, wrap(async (req, res) => res.status(201).json(await addItem(getDb(), { ...ctx(req), input: req.body }))));
  router.get('/cart/items/:cartItemUuid', wrap(async (req, res) => res.json(await getItem(getDb(), { ...ctx(req), cartItemUuid: req.params.cartItemUuid }))));
  router.patch('/cart/items/:cartItemUuid', writeLimiter, wrap(async (req, res) => res.json(await updateItem(getDb(), { ...ctx(req), cartItemUuid: req.params.cartItemUuid, input: req.body }))));
  router.delete('/cart/items/:cartItemUuid', writeLimiter, wrap(async (req, res) => res.json(await removeItem(getDb(), { guest: req.guest, cartItemUuid: req.params.cartItemUuid }))));
  router.post('/customer', writeLimiter, wrap(async (req, res) => res.json(await registerCustomer(getDb(), { guest: req.guest, input: req.body }))));
  router.post('/cart/confirm', confirmLimiter, wrap(async (req, res) => {
    const { order, replayed } = await confirmCart(getDb(), { ...ctx(req), input: req.body });
    res.status(replayed ? 200 : 201).json({
      orderNumber: order.orderNumber, estimate: order.estimate, needsQuote: order.needsQuote,
      lineCount: order.lines.length, whatsappText: cartWhatsappText(order), replayed,
    });
  }));
  return router;
}
