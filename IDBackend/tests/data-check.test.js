import test from 'node:test';
import assert from 'node:assert/strict';
import { RETIRED_COLLECTIONS, checkData, repeated } from '../platform/dataCheck.js';
import { PLATFORM_COLLECTIONS } from '../platform/collections.js';

// Only reading is possible: any other call on a collection fails the test.
const readOnlyDb = (data) => ({ collection: (name) => ({ find: () => ({ toArray: async () => structuredClone(data[name] || []) }), estimatedDocumentCount: async () => (data[name] || []).length }) });

test('repeated and broken records are counted without changing or naming a customer', async () => {
  const db = readOnlyDb({
    customers: [{ _id: 1, mobile: '9876543210' }, { _id: 2, mobile: '+91 98765 43210' }, { _id: 3, mobile: '9123456780' }, { _id: 4 }],
    leads: [{ _id: 1, phone: '919876543210', status: 'new' }, { _id: 2, phone: '9876543210', stage: 'new', openKey: '9876543210' }, { _id: 3, phone: '9123456780', status: 'closed' }, { _id: 4, phone: '9000000001', status: 'new' }],
    categories: [{ _id: 'c1', name: 'Wedding' }, { _id: 'c2', name: ' wedding ' }], subcategories: [{ _id: 's1', name: 'Gold', categoryId: 'c1' }, { _id: 's2', name: 'Old', categoryId: 'gone' }],
    listings: [{ _id: 1, title: 'Rose card', category: 'c1' }, { _id: 2, title: 'ROSE  card!', category: 'c1' }, { _id: 3, title: 'Lost card', category: 'gone' }, { _id: 4, title: 'Named', category: 'Wedding' }, { _id: 5, title: 'गुलाब', category: 'c1' }],
    prices: [{ price: 10 }, { price: 10 }, { price: 0 }], payments: [{ _id: 1 }],
  });
  const image = (url) => [{ url }];
  const { checks, found } = await checkData(db, [
    { kind: 'wedding_card', codeLabel: 'M 501', images: image('a') }, { kind: 'wedding_card', codeLabel: 'm-501', images: image('b') },
    { kind: 'mis_item', name: 'Banner', misTitle: 'Banner', images: image('b') }, { kind: 'mis_item', name: 'Banners', misTitle: 'Banners', duplicateOf: 'x', images: [] },
  ]);
  const n = Object.fromEntries(checks.map((c) => [c.key, c.count]));
  assert.deepEqual(n, { card_codes: 1, product_names: 1, product_photos: 1, customers: 1, leads: 1, leads_unlinked: 1, listings: 1, listings_lost: 1, subcategories_lost: 1, categories: 1, subcategories: 0, titles: 0, religions: 0, prices: 1, retired: 1 });
  assert.equal(found, 12);
  assert.doesNotMatch(JSON.stringify(checks), /9876543210|9123456780/);
  assert.deepEqual(checks.find((c) => c.key === 'retired').examples, ['payments']);
  assert.equal((await checkData(readOnlyDb({}))).found, 0);
  assert.deepEqual(repeated([{ k: '' }, { k: '' }], (r) => r.k), []);
});

test('retired tables are no longer created', () => {
  for (const name of RETIRED_COLLECTIONS) assert.ok(!PLATFORM_COLLECTIONS.some((c) => c.name === name), name);
});
