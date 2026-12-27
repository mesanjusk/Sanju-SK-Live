// Looks for repeated and broken records in the website's own data. Reads only:
// nothing is changed, merged or deleted here, and no customer name or number is returned.
import { normalizeMobile } from './shopCart.js';
import { isOpenStage, stageOf } from './storefront/leads.js';

// Created by earlier versions at start-up; no code has ever stored anything in them.
export const RETIRED_COLLECTIONS = Object.freeze(['production_jobs', 'payments', 'print_presets', 'ai_usage']);

const plain = (v) => String(v ?? '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
/** Rows sharing a key, as lists of two or more. Rows without a key are left out. */
export function repeated(rows, keyOf) {
  const groups = new Map();
  for (const row of rows) { const key = keyOf(row); if (key) groups.set(key, [...(groups.get(key) || []), row]); }
  return [...groups.values()].filter((g) => g.length > 1);
}
const names = (groups, nameOf) => groups.slice(0, 20).map((g) => `${[...new Set(g.map(nameOf))].join(' / ')} (${g.length})`);

/**
 * @param db    website database
 * @param items products as the shop shows them (storefront view items)
 * @returns {Promise<{ checkedAt, found, checks: [{ key, label, count, examples, advice }] }>}
 */
export async function checkData(db, items = [], { now = new Date() } = {}) {
  const read = (name, fields) => db.collection(name).find({}, { projection: fields, maxTimeMS: 15000 }).toArray();
  const [customers, leads, listings, categories, subcategories, titles, religions, prices, ...retired] = await Promise.all([
    read('customers', { mobile: 1 }), read('leads', { phone: 1, stage: 1, status: 1, openKey: 1 }),
    read('listings', { title: 1, category: 1, subcategory: 1 }), read('categories', { name: 1 }), read('subcategories', { name: 1, categoryId: 1 }),
    read('titles', { name: 1 }), read('religions', { name: 1 }), read('prices', { price: 1 }),
    ...RETIRED_COLLECTIONS.map((name) => db.collection(name).estimatedDocumentCount()),
  ]);
  const checks = [];
  const add = (key, label, list, advice, examples = []) => checks.push({ key, label, count: typeof list === 'number' ? list : list.length, examples, advice });
  const open = leads.filter((l) => isOpenStage(stageOf(l)));
  // Older designs may hold the category's name instead of its ID.
  const known = (rows) => new Set(rows.flatMap((c) => [String(c._id), c.name])), inCategory = known(categories), inSubcategory = known(subcategories);
  const lost = (id, set) => Boolean(id) && !set.has(String(id));

  const cards = repeated(items.filter((i) => i.kind === 'wedding_card' && !i.baseUuid), (i) => plain(i.codeLabel));
  add('card_codes', 'Wedding card numbers used by more than one card', cards, 'Correct the number in MIS.', names(cards, (i) => i.codeLabel));
  const sameName = items.filter((i) => i.duplicateOf);
  add('product_names', 'Products repeating another product’s name', sameName, 'Only one is shown to customers. Rename or remove the other in MIS.', sameName.slice(0, 20).map((i) => i.misTitle));
  const photos = repeated(items.filter((i) => i.images?.length), (i) => i.images[0].url);
  add('product_photos', 'Main photos used by more than one product', photos, 'Give each product its own photo.', names(photos, (i) => i.codeLabel || i.name));
  const customerGroups = repeated(customers, (c) => normalizeMobile(c.mobile));
  add('customers', 'Mobile numbers saved for more than one customer', customerGroups, 'These need joining. Their orders must be moved first.');
  const leadGroups = repeated(open, (l) => normalizeMobile(l.phone));
  add('leads', 'Mobile numbers with more than one open lead', leadGroups, 'Close the older lead in Lead follow-up.');
  add('leads_unlinked', 'Open leads that a returning customer will not continue', open.filter((l) => !l.openKey && normalizeMobile(l.phone) && !open.some((o) => o.openKey === normalizeMobile(l.phone))), 'Run “npm run migrate:leads” once. It can be taken back.');

  const listingGroups = repeated(listings, (l) => plain(l.title) && `${plain(l.title)}|${l.category || ''}|${l.subcategory || ''}`);
  add('listings', 'Gallery designs with the same title in one category', listingGroups, 'Different designs may share a title. Delete one only if the photo is the same too.', names(listingGroups, (l) => l.title));
  const lostListings = listings.filter((l) => lost(l.category, inCategory) || lost(l.subcategory, inSubcategory));
  add('listings_lost', 'Gallery designs in a category that no longer exists', lostListings, 'Choose a category again.', lostListings.slice(0, 20).map((l) => l.title));
  const lostSubs = subcategories.filter((s) => lost(s.categoryId, inCategory));
  add('subcategories_lost', 'Subcategories whose category no longer exists', lostSubs, 'Choose a category again, or delete the subcategory.', lostSubs.slice(0, 20).map((s) => s.name));
  const lists = [['categories', 'Category names entered twice', categories, (c) => plain(c.name)], ['subcategories', 'Subcategory names entered twice in one category', subcategories, (s) => plain(s.name) && `${plain(s.name)}|${s.categoryId || ''}`],
    ['titles', 'Titles entered twice', titles, (t) => plain(t.name)], ['religions', 'Religions entered twice', religions, (r) => plain(r.name)], ['prices', 'Prices entered twice', prices, (p) => (p.price == null ? '' : 'p' + Number(p.price))]];
  for (const [key, label, rows, keyOf] of lists) { const groups = repeated(rows, keyOf); add(key, label, groups, 'Keep one and delete the other.', names(groups, (x) => String(x.name ?? x.price))); }
  add('retired', 'Records in tables the website no longer uses', retired.reduce((a, b) => a + b, 0), 'Look at them before removing the tables.', RETIRED_COLLECTIONS.filter((_, i) => retired[i]));
  return { checkedAt: now, found: checks.filter((c) => c.count).length, checks };
}
