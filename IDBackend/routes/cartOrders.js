// Website cart orders for staff (Orders permission).
//
//   POST  /api/workspace/cart-orders/list        { stage?, search?, before? }  newest first
//   GET   /api/workspace/cart-orders/:orderUuid  one order with its designs and photos
//   PATCH /api/workspace/cart-orders/:orderUuid  { from, stage, note? }
//   POST  /api/workspace/cart-orders/:orderUuid/journey  { action, … }  price, approval, payment, proof
//   POST  /api/workspace/cart-orders/:orderUuid/website  { cartItemUuid, action }  publish or pause a wedding website, or its links
//
// The list is a POST so mobile numbers stay out of URLs and logs. Prices and
// cancelling need order finance access, as on the Orders screen.
import express from 'express';
import { assertSafeDatabase, prefixedDb } from '../utils/collectionPrefix.mjs';
import { canManageOrderFinance, canManageOrders } from '../utils/workspaceAccess.js';
import {
  CartOrderConflict, CartOrderInputError, CartOrderNotFound, findCartOrder, listCartOrders, readCartOrder, recordWebsiteStep, updateCartOrder,
} from '../platform/cartOrders.js';
import { WebsiteError, pauseWebsite, publishWebsite, websiteForStaff, websiteLinks } from '../platform/websites.js';
import { JourneyConflict, JourneyError, staffJourney } from '../platform/storefront/journey.js';

export function createCartOrdersRouter({ verify, getDb: rawDb, catalog, newId, onChange = () => {}, env = process.env }) {
  const router = express.Router();
  const getDb = () => {
    const db = rawDb();
    if (!db) throw new Error('Database not connected');
    assertSafeDatabase(db.databaseName, env);
    return prefixedDb(db, env);
  };
  router.use((_req, res, next) => { res.set('Cache-Control', 'private, no-store'); next(); });
  router.use(verify, (req, res, next) => {
    if (!canManageOrders(req.user)) return res.status(403).json({ message: 'Your account does not have access to orders.' });
    req.finance = canManageOrderFinance(req.user);
    return next();
  });
  const wrap = (fn) => (req, res) => Promise.resolve().then(() => fn(req, res)).catch((error) => {
    if (error instanceof JourneyError || error instanceof WebsiteError) return res.status(422).json({ message: error.message });
    if (error instanceof JourneyConflict) return res.status(409).json({ message: error.message });
    if (error instanceof CartOrderInputError) return res.status(422).json({ message: error.message });
    if (error instanceof CartOrderNotFound) return res.status(404).json({ message: error.message });
    if (error instanceof CartOrderConflict) return res.status(409).json({ message: error.message });
    console.error('Cart orders error:', error?.name || 'Error', error?.codeName || error?.code || '');
    return res.status(503).json({ message: 'Cart orders are temporarily unavailable. Please try again.' });
  });
  // Tell MIS in the background; a failed message never blocks staff.
  const changed = (orderUuid) => void findCartOrder(getDb(), orderUuid).then((order) => onChange(order)).catch(() => {});
  const cloudImage = (value) => (/^https:\/\/res\.cloudinary\.com\/[\w-]+\/image\/upload\/[^\s]+$/.test(value || '') ? value : '');
  const read = (req) => readCartOrder(getDb(), { orderUuid: req.params.orderUuid, finance: req.finance, catalog, newId });

  router.post('/list', wrap(async (req, res) => {
    const { stage, search, before } = req.body ?? {};
    res.json(await listCartOrders(getDb(), { stage, search, before, finance: req.finance, newId }));
  }));
  router.get('/:orderUuid', wrap(async (req, res) => res.json(await read(req))));
  router.patch('/:orderUuid', wrap(async (req, res) => {
    await updateCartOrder(getDb(), { orderUuid: req.params.orderUuid, input: req.body, finance: req.finance, actor: req.user.username });
    changed(req.params.orderUuid);
    res.json(await read(req));
  }));
  // Final price, approval, confirmation, payments, proof: { action, … }
  router.post('/:orderUuid/journey', wrap(async (req, res) => {
    if (!req.finance && req.body?.action !== 'proof') return res.status(403).json({ message: 'Only a manager can change prices, confirmations and payments.' });
    const order = await findCartOrder(getDb(), req.params.orderUuid);
    await staffJourney(getDb(), order, req.body, { actor: String(req.user.username || 'Staff').slice(0, 150), cloudImage });
    changed(req.params.orderUuid);
    return res.json(await read(req));
  }));
  // Wedding website on the order: { cartItemUuid, action: 'publish' | 'pause' | 'links' }
  router.post('/:orderUuid/website', wrap(async (req, res) => {
    const db = getDb(), order = await findCartOrder(db, req.params.orderUuid), { cartItemUuid, action } = req.body ?? {};
    const id = order.lines.find((l) => l.cartItemUuid === cartItemUuid)?.website?.invitationId;
    if (!id) throw new CartOrderNotFound('This order has no wedding website.');
    if (order.stage === 'cancelled' && action !== 'pause') throw new WebsiteError('This order is cancelled.');
    if (action === 'links') return res.json(websiteLinks(await websiteForStaff(db, id, { newId })));
    if (!['publish', 'pause'].includes(action)) throw new WebsiteError('Choose publish or pause.');
    const site = action === 'publish' ? await publishWebsite(db, id, { newId, mobile: order.customer?.mobile }) : await pauseWebsite(db, id, { newId });
    await recordWebsiteStep(db, order, { action, site, actor: String(req.user.username || 'Staff').slice(0, 150) });
    changed(order.orderUuid);
    return res.json({ ...await read(req), ...(action === 'publish' ? { links: websiteLinks(site) } : {}) });
  }));
  return router;
}
