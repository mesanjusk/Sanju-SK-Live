// Loads and caches what the storefront needs around the MIS catalogue, and
// joins it all into one view. The MIS router calls `decorate` each time it
// refreshes its products, so the shop, the cart and the older catalogue API
// always agree on prices, holds and names.

import { applyPriceDecisions, inspectPrices, reviewState } from './priceCheck.js';
import { buildView } from './view.js';
import { ensureMerchIndexes, readMerch } from './merchandising.js';
import { defaultSettings, readSettings } from './settings.js';
import { ensureLeadIndexes } from './leads.js';
import { ensureShortlistIndexes } from './shortlists.js';
import { ensureQuotationIndexes } from './quotations.js';
import { websiteProducts, withWebsites } from '../websites.js';

const STATS_MS = 10 * 60_000, WINDOW_DAYS = 90, NEW_DAYS = 120;

export async function readReviews(db) {
  const rows = await db.collection('price_reviews').find({}, { projection: { _id: 0 } }).limit(20000).toArray();
  return new Map(rows.map((r) => [r.productUuid, r]));
}

/** Real activity only: consented product views, saved cards and orders placed here. */
export async function readStats(db, now = new Date()) {
  const since = new Date(now.getTime() - WINDOW_DAYS * 864e5), out = new Map();
  const add = (id, key, n) => { if (!id) return; const row = out.get(id) || { views: 0, saves: 0, orders: 0 }; row[key] += n; out.set(id, row); };
  const [views, saves, orders] = await Promise.all([
    db.collection('visitors').aggregate([{ $match: { event: 'product_view', createdAt: { $gte: since }, productId: { $ne: '' } } }, { $group: { _id: { p: '$productId', v: '$visitorId' } } }, { $group: { _id: '$_id.p', n: { $sum: 1 } } }], { maxTimeMS: 5000 }).toArray(),
    db.collection('shortlists').aggregate([{ $match: { deletedAt: null } }, { $unwind: '$items' }, { $group: { _id: { p: '$items', g: '$guestKey' } } }, { $group: { _id: '$_id.p', n: { $sum: 1 } } }], { maxTimeMS: 5000 }).toArray(),
    db.collection('cart_orders').aggregate([{ $match: { stage: { $ne: 'cancelled' } } }, { $unwind: '$lines' }, { $group: { _id: '$lines.productUuid', n: { $sum: 1 } } }], { maxTimeMS: 5000 }).toArray(),
  ]);
  views.forEach((r) => add(r._id, 'views', r.n)); saves.forEach((r) => add(r._id, 'saves', r.n)); orders.forEach((r) => add(r._id, 'orders', r.n));
  return out;
}

/**
 * When each design, or its first photo, appeared on the website. The first run
 * records what already exists without a date, so old stock is never "new".
 */
export async function trackFirstSeen(db, products, hasPhoto, now = new Date()) {
  const col = db.collection('product_first_seen');
  const rows = new Map((await col.find({}).toArray()).map((r) => [r.productUuid, r]));
  const baseline = rows.size === 0, writes = [];
  for (const p of products) {
    const row = rows.get(p.productUuid), photo = hasPhoto(p);
    if (!row) {
      const fresh = { productUuid: p.productUuid, at: baseline ? null : now, photo, photoAt: baseline || !photo ? null : now };
      rows.set(p.productUuid, fresh); writes.push({ updateOne: { filter: { productUuid: p.productUuid }, update: { $setOnInsert: fresh }, upsert: true } });
    } else if (photo && !row.photo) {
      Object.assign(row, { photo: true, photoAt: now });
      writes.push({ updateOne: { filter: { productUuid: p.productUuid }, update: { $set: { photo: true, photoAt: now } } } });
    }
  }
  if (writes.length) await col.bulkWrite(writes, { ordered: false });
  const cut = now.getTime() - NEW_DAYS * 864e5;
  return new Map([...rows].flatMap(([id, r]) => { const at = r.photoAt || r.at; return at && at.getTime() > cut ? [[id, at]] : []; }));
}

export function createStorefrontService({ getDb, now = () => new Date(), log = console.error }) {
  let stats = { at: 0, value: new Map() }, indexes = null, state = null;
  const failed = (what, error) => log(`Storefront ${what} unavailable:`, error?.codeName || error?.name || 'Error', String(error?.message || '').slice(0, 200));
  // Indexes are built once in the background. A failure is logged and never stops the shop.
  const ensureIndexes = () => {
    indexes ??= Promise.resolve().then(() => { const db = getDb(); return Promise.allSettled([ensureMerchIndexes(db), ensureLeadIndexes(db), ensureShortlistIndexes(db), ensureQuotationIndexes(db)]); })
      .then((all) => all.filter((r) => r.status === 'rejected').forEach((r) => failed('index', r.reason)));
    return indexes;
  };

  /** Adds the storefront view to a freshly built MIS catalogue. */
  async function decorate(catalogue) {
    let db = null, settings = defaultSettings(), merch = new Map(), reviews = new Map(), seen = new Map();
    try {
      db = getDb(); void ensureIndexes();
      [settings, merch, reviews] = await Promise.all([readSettings(db), readMerch(db), readReviews(db)]);
      if (now().getTime() - stats.at > STATS_MS) stats = { at: now().getTime(), value: await readStats(db, now()).catch((e) => { failed('statistics', e); return stats.value; }) };
      const photos = (p) => (p.images?.length && !p.imagePlaceholder) || Boolean(merch.get(p.productUuid)?.images?.length);
      seen = await trackFirstSeen(db, catalogue.products, photos, now()).catch((e) => { failed('new-design dates', e); return new Map(); });
    } catch (error) {
      // Without website details the shop still works, and suspicious prices are still held.
      failed('details', error);
    }
    const source = catalogue.products, rows = inspectPrices(source);
    const products = applyPriceDecisions(source, rows, reviews, { hold: settings.policy.holdSuspiciousPrices });
    const view = buildView({ products, categories: catalogue.categories, merch, stats: stats.value, seen, settings });
    // Website photos and names also reach the cart and the print studio.
    const shown = products.map((p) => { const i = view.byUuid.get(p.productUuid); return i.images.length ? { ...p, images: i.images.map((x) => x.url), imageAlts: i.images.map((x) => x.alt || i.name), imagePlaceholder: false } : p; });
    state = { settings, merch, reviews, view, priceRows: rows.map((r) => ({ ...r, state: reviewState(r, reviews.get(r.productUuid)), review: reviews.get(r.productUuid) || null })), source: new Map(source.map((p) => [p.productUuid, p])), products: new Map(shown.map((p) => [p.productUuid, p])), at: now() };
    // Wedding websites have no MIS record, so they skip the price check and the newer shop pages.
    const websites = db ? await websiteProducts(db, settings).catch((e) => { failed('wedding websites', e); return []; }) : [];
    return withWebsites({ ...catalogue, products: shown, storefront: state }, websites);
  }
  return { decorate, ensureIndexes, current: () => state };
}
