// Public, read-only catalogue and price quotes from the live MIS database.
//
//   GET  /api/mis-catalogue/status (counts only)
//   GET  /api/mis-catalogue/categories
//   GET  /api/mis-catalogue/products?category=&q=&limit=&offset=
//   GET  /api/mis-catalogue/products/:uuid   (or the item's URL slug)
//   GET  /api/mis-catalogue/products/:uuid/related?limit=  ("more like this")
//   POST /api/mis-catalogue/price-quote { productUuid, qty, width, height, sizeUnit, selected, nameLabelQty, addons, choices }
//   POST /api/mis-catalogue/price-choices { productUuid, choices }  (items priced from MIS "Options & prices")
//
// Off unless MIS_CATALOGUE_ENABLED=1 and MIS_DATABASE_URI are set. Every
// response is built from the allow-list in utils/misCatalog.js, so supplier
// cost, the price cipher, markup, discounts, vendors and notes never leave.

import express from 'express';
import { rateLimit, isInternalCall } from '../platform/rateLimit.js';
import { buildCatalog, loadMisCatalogInputs, priceChoices, priceQuote, toPublicProduct } from '../utils/misCatalog.js';
import { connectMisReadOnly, misCatalogueEnabled } from '../utils/misReadOnly.js';
import { relatedProducts } from '../utils/relatedProducts.js';

const CACHE_MS = 60 * 1000;
const STALE_MS = 10 * 60 * 1000;

export function createMisCatalogueRouter({ env = process.env, mongoose, connect = connectMisReadOnly, now = () => new Date(), decorate = async (value) => value } = {}) {
  const router = express.Router();
  let cache = null;
  let loading = null;
  let version = 0;

  router.use((req, res, next) => {
    if (!misCatalogueEnabled(env)) return res.status(503).json({ message: 'MIS catalogue is not enabled.' });
    res.set('Cache-Control', 'public, max-age=30');
    return next();
  });

  /**
   * Prices and carts always use data under a minute old. Pages may show the
   * last copy for up to ten minutes while a new one loads (`stale: true`), so
   * no visitor waits for the database.
   */
  async function catalog({ stale = false } = {}) {
    const age = cache ? now().getTime() - cache.at : Infinity;
    if (age < CACHE_MS) return cache.value;
    if (!loading) {
      const started = version;
      loading = (async () => {
        const mis = await connect({ env, mongoose });
        const hiddenItemUuids = String(env.MIS_HIDDEN_ITEM_UUIDS || '').split(',');
        // On unless set to 0: show items without a rate card as "price on
        // request" and wedding designs without a photo with a placeholder.
        const inputs = await loadMisCatalogInputs(mis);
        // `decorate` adds website details and approved prices (platform/storefront/service.js).
        const value = await decorate(buildCatalog({ ...inputs, hiddenItemUuids,
          publishUnpriced: env.MIS_SHOW_UNPRICED !== '0', publishWithoutImage: env.MIS_SHOW_WITHOUT_IMAGE !== '0' }));
        value.visibilityReady = inputs.visibilityReady;
        value.byUuid = new Map(value.products.map((p) => [p.productUuid, p]));
        // An item with designs is not listed itself: its designs are.
        value.listed = value.products.filter((p) => !p.unlisted);
        value.designsOf = new Map();
        for (const p of value.products) if (p.baseUuid) value.designsOf.set(p.baseUuid, [...(value.designsOf.get(p.baseUuid) || []), p]);
        // Items with website details can also be opened by their URL slug.
        value.bySlug = new Map(value.products.filter((p) => p.details && p.slug).map((p) => [p.slug, p]));
        // A staff change during the load makes this copy out of date already.
        if (started === version) cache = { at: now().getTime(), value };
        return value;
      })().finally(() => { loading = null; });
    }
    if (stale && age < STALE_MS) { loading.catch(() => {}); return cache.value; }
    return loading;
  }

  const fail = (res, error) => {
    console.error('MIS catalogue unavailable:', error?.name || 'Error', error?.codeName || '');
    // Fail closed: no partial catalogue, no guessed prices.
    return res.status(503).json({ message: 'Catalogue temporarily unavailable.' });
  };

  async function seoCatalog() {
    const value = await catalog();
    if (!value.visibilityReady) throw new Error('Catalogue visibility unavailable');
    return value;
  }

  router.get('/seo-product/:id', rateLimit({ windowMs: 60_000, max: 120, skip: isInternalCall }), async (req, res) => {
    try {
      const c = await seoCatalog();
      const found = c.byUuid.get(req.params.id) || c.bySlug.get(req.params.id);
      // The item's old address counts as its first design, where it sends visitors.
      const p = found?.unlisted ? c.designsOf.get(found.productUuid)[0] : found;
      if (!p) return res.status(404).json({ message: 'Product not found.' });
      const { productUuid, title, images, imagePlaceholder, details, website } = toPublicProduct(p);
      return res.json({ result: { productUuid, title, images, imagePlaceholder, details, website } });
    } catch (error) { return fail(res, error); }
  });
  router.use(rateLimit({ windowMs: 60_000, max: 120, skip: isInternalCall }));

  // Counts only: how many MIS items were published and why others were not.
  router.get('/status', async (req, res) => {
    try {
      const c = await catalog();
      return res.json({ products: c.listed.length, categories: c.categories.length, skipped: c.skipped });
    } catch (error) { return fail(res, error); }
  });

  router.get('/categories', async (req, res) => {
    try { return res.json({ result: (await catalog()).categories }); } catch (error) { return fail(res, error); }
  });

  router.get('/products', async (req, res) => {
    try {
      const c = await catalog();
      const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 40));
      const offset = Math.min(1_000_000, Math.max(0, Number(req.query.offset) || 0));
      const category = String(req.query.category || '');
      const q = String(req.query.q || '').trim().toLowerCase().slice(0, 80);
      let rows = c.listed;
      if (category) rows = rows.filter((p) => p.categoryId === category);
      if (q) rows = rows.filter((p) => p.title.toLowerCase().includes(q) || (p.code || '').includes(q) || (p.designCode || '').toLowerCase().includes(q));
      return res.json({ result: rows.slice(offset, offset + limit).map(toPublicProduct), total: rows.length, limit, offset });
    } catch (error) { return fail(res, error); }
  });

  router.get('/products/:uuid', async (req, res) => {
    try {
      const c = await catalog();
      const product = c.byUuid.get(String(req.params.uuid)) || c.bySlug.get(String(req.params.uuid));
      if (!product) return res.status(404).json({ message: 'Product not found.' });
      return res.json({ result: toPublicProduct(product, { others: c.designsOf.get(product.baseUuid || product.productUuid) }) });
    } catch (error) { return fail(res, error); }
  });

  router.get('/products/:uuid/related', async (req, res) => {
    try {
      const c = await catalog();
      const product = c.byUuid.get(String(req.params.uuid)) || c.bySlug.get(String(req.params.uuid));
      if (!product) return res.status(404).json({ message: 'Product not found.' });
      const limit = Math.min(60, Math.max(1, Number(req.query.limit) || 24));
      return res.json({ result: relatedProducts(c.listed.filter((p) => !p.baseUuid || p.baseUuid !== (product.baseUuid || product.productUuid)), product, limit).map(toPublicProduct) });
    } catch (error) { return fail(res, error); }
  });

  router.post('/price-quote', express.json({ limit: '4kb' }), async (req, res) => {
    try {
      res.set('Cache-Control', 'no-store');
      const body = req.body || {};
      const product = (await catalog()).byUuid.get(String(body.productUuid || ''));
      if (!product) return res.status(404).json({ message: 'Product not found.' });
      const quote = priceQuote(product, body, { secret: env.MIS_QUOTE_SECRET, now: now() });
      if (quote.priceOnRequest) return res.status(409).json({ message: quote.error, priceOnRequest: true });
      if (quote.error) return res.status(400).json({ message: quote.error });
      return res.json({ result: quote });
    } catch (error) { return fail(res, error); }
  });

  router.post('/price-choices', express.json({ limit: '4kb' }), async (req, res) => {
    try {
      res.set('Cache-Control', 'no-store');
      const body = req.body || {};
      const product = (await catalog()).byUuid.get(String(body.productUuid || ''));
      if (!product) return res.status(404).json({ message: 'Product not found.' });
      const result = priceChoices(product, body.choices);
      if (result.error) return res.status(400).json({ message: result.error });
      return res.json({ result });
    } catch (error) { return fail(res, error); }
  });

  // The website cart prices lines with the same cached catalogue (server side only).
  router.catalog = catalog;
  router.seoCatalog = seoCatalog;
  // After a staff change, so it shows at once instead of within a minute.
  router.refresh = () => { version += 1; cache = null; loading = null; };
  router.quote = (product, body) => priceQuote(product, body, { secret: env.MIS_QUOTE_SECRET, now: now() });
  return router;
}
