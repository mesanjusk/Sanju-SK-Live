// Website details of MIS products (`product_merchandising`): names, wording,
// photos, filter tags, show/hide. Kept apart from MIS and keyed by the
// permanent product UUID, so a MIS update can never overwrite them and they
// never overwrite MIS.

import { cleanAttributes, cleanText } from './attributes.js';

export class MerchError extends Error {}
const COLLECTION = 'product_merchandising', HISTORY = 'product_merchandising_history';
export const isProductUuid = (v) => /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(String(v ?? ''));
export const VISIBILITY = ['auto', 'published', 'draft', 'hidden'];
export const IMAGE_ROLES = ['front', 'inside', 'back', 'envelope', 'detail', ''];

export const ensureMerchIndexes = (db) => Promise.all([
  db.collection(COLLECTION).createIndex({ productUuid: 1 }, { unique: true }),
  db.collection(HISTORY).createIndex({ batch: 1 }), db.collection(HISTORY).createIndex({ productUuid: 1, at: -1 }),
  db.collection('product_first_seen').createIndex({ productUuid: 1 }, { unique: true }),
  db.collection('price_reviews').createIndex({ productUuid: 1 }, { unique: true }),
]);

export async function readMerch(db) {
  const rows = await db.collection(COLLECTION).find({}, { projection: { _id: 0 } }).limit(20000).toArray();
  return new Map(rows.map((r) => [r.productUuid, r]));
}

const lines = (value, max) => (Array.isArray(value) ? value : String(value ?? '').split('\n')).map((v) => cleanText(v, 160)).filter(Boolean).slice(0, max);
const videoLink = (value) => {
  const v = cleanText(value, 300);
  if (!v) return '';
  try { const u = new URL(v); if (u.protocol === 'https:' && /(^|\.)(youtube\.com|youtu\.be|res\.cloudinary\.com)$/.test(u.hostname)) return u.href; } catch { /* below */ }
  throw new MerchError('Use a YouTube link, or a video from the media library.');
};

/** Fields present in `input`, validated. An empty value clears the field. */
export function parseMerch(input = {}) {
  const set = {};
  const text = (key, max) => { if (Object.hasOwn(input, key)) set[key] = cleanText(input[key], max); };
  text('name', 90); text('badge', 20); text('deliveryNote', 200);
  if (Object.hasOwn(input, 'description')) set.description = String(input.description ?? '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim().slice(0, 4000);
  if (Object.hasOwn(input, 'visibility')) { if (!VISIBILITY.includes(input.visibility)) throw new MerchError('Choose a status.'); set.visibility = input.visibility; }
  if (Object.hasOwn(input, 'availability')) { if (!['available', 'out_of_stock'].includes(input.availability)) throw new MerchError('Choose if it is available.'); set.availability = input.availability; }
  if (Object.hasOwn(input, 'featured')) set.featured = input.featured === true;
  if (Object.hasOwn(input, 'searchIndexable')) set.searchIndexable = input.searchIndexable !== false;
  for (const [key, max] of [['minQty', 1000000], ['sortOrder', 100000]]) {
    if (!Object.hasOwn(input, key)) continue;
    const n = Number(input[key] || 0);
    if (!Number.isSafeInteger(n) || n < 0 || n > max) throw new MerchError('Enter a whole number.');
    set[key] = n;
  }
  if (Object.hasOwn(input, 'attributes')) set.attributes = cleanAttributes(input.attributes);
  if (Object.hasOwn(input, 'videoUrl')) set.videoUrl = videoLink(input.videoUrl);
  if (Object.hasOwn(input, 'inclusions')) set.inclusions = lines(input.inclusions, 12);
  if (Object.hasOwn(input, 'exclusions')) set.exclusions = lines(input.exclusions, 12);
  if (Object.hasOwn(input, 'faqs')) set.faqs = (Array.isArray(input.faqs) ? input.faqs : []).map((f) => ({ q: cleanText(f?.q, 160), a: cleanText(f?.a, 800) })).filter((f) => f.q && f.a).slice(0, 10);
  if (!Object.keys(set).length) throw new MerchError('Nothing to save.');
  return set;
}

/** Library asset IDs to stored photos. Web addresses from the browser are never trusted. */
export async function resolveImages(db, list) {
  const wanted = (Array.isArray(list) ? list : []).slice(0, 12).map((i) => ({ assetUuid: String(i?.assetUuid ?? ''), role: IMAGE_ROLES.includes(i?.role) ? i.role : '', alt: cleanText(i?.alt, 140) }));
  const rows = await db.collection('assets').find({ assetUuid: { $in: wanted.map((w) => w.assetUuid) }, visibility: 'public', status: 'active', resourceType: 'image' }).toArray();
  const byUuid = new Map(rows.map((a) => [a.assetUuid, a]));
  const missing = wanted.filter((w) => !byUuid.has(w.assetUuid));
  if (missing.length) throw new MerchError(`${missing.length} photo(s) are no longer in the media library.`);
  return wanted.map((w) => { const a = byUuid.get(w.assetUuid); return { assetUuid: a.assetUuid, url: a.originalUrl, width: a.width, height: a.height, role: w.role, alt: w.alt }; });
}

/**
 * Apply one change to many products. The values before the change are kept
 * under `batch`, so the whole edit can be undone in one step.
 */
export async function saveMerch(db, ids, change, { actor, batch, now = new Date() }) {
  const col = db.collection(COLLECTION);
  const before = new Map((await col.find({ productUuid: { $in: ids } }).toArray()).map((r) => [r.productUuid, r]));
  const history = [], writes = [];
  for (const productUuid of ids) {
    const old = before.get(productUuid) || {};
    const set = typeof change === 'function' ? change(old, productUuid) : { ...change };
    if (!set || !Object.keys(set).length) continue;
    if (set.attributes && change.mergeAttributes) set.attributes = { ...(old.attributes || {}), ...set.attributes };
    delete set.mergeAttributes;
    history.push({ batch, productUuid, at: now, by: actor, before: Object.fromEntries(Object.keys(set).map((k) => [k, old[k] ?? null])), changed: Object.keys(set) });
    writes.push({ updateOne: { filter: { productUuid }, update: { $set: { ...set, updatedAt: now, updatedBy: actor }, $setOnInsert: { productUuid, createdAt: now }, $inc: { revision: 1 } }, upsert: true } });
  }
  if (!writes.length) return 0;
  await db.collection(HISTORY).insertMany(history);
  await col.bulkWrite(writes, { ordered: false });
  return writes.length;
}

export async function undoMerch(db, batch, { actor }) {
  const rows = await db.collection(HISTORY).find({ batch: String(batch), undoneAt: null }).toArray();
  if (!rows.length) throw new MerchError('This change was already undone, or is too old.');
  const now = new Date();
  await db.collection(COLLECTION).bulkWrite(rows.map((r) => ({ updateOne: { filter: { productUuid: r.productUuid }, update: {
    $set: { ...Object.fromEntries(Object.entries(r.before).filter(([, v]) => v !== null)), updatedAt: now, updatedBy: actor },
    ...(Object.values(r.before).some((v) => v === null) ? { $unset: Object.fromEntries(Object.entries(r.before).filter(([, v]) => v === null).map(([k]) => [k, ''])) } : {}), $inc: { revision: 1 },
  } } })), { ordered: false });
  await db.collection(HISTORY).updateMany({ batch: String(batch) }, { $set: { undoneAt: now, undoneBy: actor } });
  return rows.length;
}
export async function recentBatches(db) {
  return db.collection(HISTORY).aggregate([{ $sort: { at: -1 } }, { $limit: 5000 }, { $group: { _id: '$batch', at: { $max: '$at' }, by: { $first: '$by' }, count: { $sum: 1 }, changed: { $first: '$changed' }, undoneAt: { $first: '$undoneAt' } } }, { $sort: { at: -1 } }, { $limit: 15 }]).toArray()
    .then((rows) => rows.map((r) => ({ batch: r._id, at: r.at, by: r.by, count: r.count, changed: r.changed, undone: Boolean(r.undoneAt) })));
}

const ROLE_WORDS = { front: 'front', cover: 'front', main: 'front', inside: 'inside', inner: 'inside', insert: 'inside', back: 'back', rear: 'back', envelope: 'envelope', env: 'envelope', cover2: 'front', detail: 'detail', close: 'detail', closeup: 'detail' };
/**
 * Which card a photo belongs to, from its file name: "M-508.jpg",
 * "sk_m_508 inside.png", "508-back.jpeg", "K1204 (2).jpg".
 * Returns { code, brand, role } or null when no card number is found.
 */
export function matchFileName(name, codes) {
  const base = String(name ?? '').replace(/\.[a-z0-9]{2,5}$/i, '').replace(/\(\d+\)|copy/gi, ' ').toLowerCase();
  const found = [...base.matchAll(/(?:^|[^a-z0-9])(?:sk[\s_-]*)?\(?([a-z]{1,3})?\)?[\s_-]*(\d{3,5})(?![0-9])/g)];
  for (const m of found) {
    const code = m[2], brand = (m[1] || '').toUpperCase();
    const hits = codes.filter((c) => c.code === code && (!brand || c.brand === brand));
    if (hits.length !== 1) continue; // unknown, or the same number in two series
    const word = base.replace(m[0], ' ').match(/[a-z]+/g)?.map((w) => ROLE_WORDS[w]).find(Boolean);
    return { productUuid: hits[0].productUuid, code: hits[0].codeLabel, role: word || 'front' };
  }
  return null;
}
