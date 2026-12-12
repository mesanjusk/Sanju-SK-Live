import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { buildCatalog, priceQuote } from '../utils/misCatalog.js';
import { relatedProducts } from '../utils/relatedProducts.js';
import { cartFailureReason, createShopCartRouter } from '../routes/shopCart.js';
import { issueGuestToken } from '../platform/designStore.js';
import { normalizeMobile, cleanPrint, cleanOptions, cartWhatsappText } from '../platform/shopCart.js';

// ---- tiny in-memory Mongo stand-in ----------------------------------------
const get = (doc, path) => path.split('.').reduce((v, k) => (v == null ? v : v[k]), doc);
const matches = (doc, filter) => Object.entries(filter).every(([k, cond]) => {
  const v = get(doc, k);
  if (cond && typeof cond === 'object' && '$in' in cond) return cond.$in.includes(v);
  return v === cond;
});
const setPath = (doc, path, value) => {
  const keys = path.split('.');
  let cur = doc;
  keys.slice(0, -1).forEach((k) => { cur[k] ??= {}; cur = cur[k]; });
  cur[keys.at(-1)] = value;
};
function fakeDb(databaseName = 'sanjusk') {
  const data = new Map();
  const touched = new Set();
  const collection = (name) => {
    touched.add(name);
    if (!data.has(name)) data.set(name, []);
    const rows = data.get(name);
    const apply = (doc, update, inserting) => {
      for (const [k, v] of Object.entries(update.$set || {})) setPath(doc, k, v);
      if (inserting) for (const [k, v] of Object.entries(update.$setOnInsert || {})) setPath(doc, k, v);
    };
    return {
      createIndex: async () => 'ok',
      findOne: async (f) => structuredClone(rows.find((r) => matches(r, f)) ?? null),
      countDocuments: async (f) => rows.filter((r) => matches(r, f)).length,
      insertOne: async (doc) => {
        if (name.endsWith('cart_orders') && rows.some((r) => r.idempotencyKey === doc.idempotencyKey)) throw Object.assign(new Error('dup'), { code: 11000 });
        rows.push(structuredClone(doc));
        return { insertedId: 1 };
      },
      updateOne: async (f, update, opts = {}) => {
        const row = rows.find((r) => matches(r, f));
        if (row) { apply(row, update, false); return { modifiedCount: 1 }; }
        if (opts.upsert) { const doc = structuredClone(f); apply(doc, update, true); rows.push(doc); return { upsertedCount: 1 }; }
        return { modifiedCount: 0 };
      },
      updateMany: async (f, update) => {
        const hit = rows.filter((r) => matches(r, f));
        hit.forEach((r) => apply(r, update, false));
        return { modifiedCount: hit.length };
      },
      find: (f) => {
        let out = rows.filter((r) => matches(r, f));
        const cursor = {
          sort: (s) => { const [[k, dir]] = Object.entries(s); out = [...out].sort((a, b) => (a[k] > b[k] ? dir : a[k] < b[k] ? -dir : 0)); return cursor; },
          limit: (n) => { out = out.slice(0, n); return cursor; },
          toArray: async () => structuredClone(out),
        };
        return cursor;
      },
    };
  };
  return { databaseName, collection, data, touched };
}

const catalogValue = buildCatalog({
  groups: [{ Item_group_uuid: 'g-print', Item_group: 'Commercial Printing' }, { Item_group_uuid: 'g-flex', Item_group: 'Flex Banners' }],
  items: [
    { Item_uuid: 'i-flex', Item_name: 'Star Flex Banner', Item_group: 'Flex Banners' },
    { Item_uuid: 'i-vinyl', Item_name: 'Vinyl Banner', Item_group: 'Flex Banners' },
    { Item_uuid: 'i-vc', Item_name: 'Visiting Card', Item_group: 'Commercial Printing' },
    { Item_uuid: 'i-ask', Item_name: 'Letterhead', Item_group: 'Commercial Printing' },
  ],
  rateCards: [
    { rateCard_uuid: 'r1', itemUuid: 'i-flex', pricingType: 'per_sqft', ratePerSqft: 12, minBillingSqft: 10, gstPercent: 18 },
    { rateCard_uuid: 'r3', itemUuid: 'i-vinyl', pricingType: 'per_sqft', ratePerSqft: 20 },
    { rateCard_uuid: 'r2', itemUuid: 'i-vc', pricingType: 'slab', minQty: 100, slabs: [{ minQty: 100, maxQty: 0, ratePerPiece: 1.5 }] },
  ],
  publishUnpriced: true, publishWithoutImage: true,
  options: [{ optionUuid: 'o-sides', name: 'Printing sides', scope: 'item', itemUuids: ['i-vc'], selection: 'one', status: 'active',
    choices: [{ choiceUuid: 's1', label: 'Single side', priceType: 'none', isDefault: true }, { choiceUuid: 's2', label: 'Both sides', priceType: 'per_piece', amount: 0.5 }] }],
});
catalogValue.byUuid = new Map(catalogValue.products.map((p) => [p.productUuid, p]));
const byTitle = (t) => catalogValue.products.find((p) => p.title === t);

async function server(db, env = {}) {
  const app = express();
  app.use('/api/shop', createShopCartRouter({
    getDb: () => db, catalog: async () => catalogValue, env,
    quote: (product, body) => priceQuote(product, body, { secret: 'test' }), limits: { read: 1000, write: 1000, confirm: 1000 },
  }));
  const s = app.listen(0);
  await new Promise((r) => s.once('listening', r));
  const base = `http://127.0.0.1:${s.address().port}/api/shop`;
  const call = (token) => async (method, path, body) => {
    const res = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(token ? { 'x-sk-guest': token } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: res.status, body: await res.json() };
  };
  return { s, call };
}

test('mobile numbers are normalised and print details are cleaned', () => {
  assert.equal(normalizeMobile('+91 98765 43210'), '9876543210');
  assert.equal(normalizeMobile('09876543210'), '9876543210');
  assert.equal(normalizeMobile('12345'), null);
  const p = cleanPrint({ fields: { brideName: 'Asha\u0007', 'bad key': 'x', groomName: 'R'.repeat(900) }, language: 'xx', color: 'red', price: 1 });
  assert.deepEqual(Object.keys(p.fields), ['brideName', 'groomName']);
  assert.equal(p.fields.brideName, 'Asha');
  assert.equal(p.fields.groomName.length, 600);
  assert.equal(p.language, 'en');
  assert.equal(p.color, '');
  assert.equal(p.price, undefined);
});

test('related products put the same category first and never the product itself', () => {
  const flex = byTitle('Star Flex Banner');
  const related = relatedProducts(catalogValue.products, flex, 10);
  assert.equal(related[0].title, 'Vinyl Banner');
  assert.ok(!related.some((p) => p.productUuid === flex.productUuid));
});

test('cart needs a browser token and keeps each browser separate', async () => {
  const db = fakeDb();
  const { s, call } = await server(db);
  try {
    assert.equal((await call(null)('GET', '/cart')).status, 401);
    const a = call(issueGuestToken()), b = call(issueGuestToken());
    const flex = byTitle('Star Flex Banner');
    const added = await a('POST', '/cart/items', { productUuid: flex.productUuid, qty: 2, width: 3, height: 4, sizeUnit: 'ft', price: 1 });
    assert.equal(added.status, 201);
    const cartA = (await a('GET', '/cart')).body;
    assert.equal(cartA.items.length, 1);
    assert.equal(cartA.items[0].price.total > 0, true);
    assert.equal((await b('GET', '/cart')).body.items.length, 0);
    // Browser B cannot read, edit or remove A's line.
    const id = added.body.cartItemUuid;
    assert.equal((await b('GET', '/cart/items/' + id)).status, 404);
    assert.equal((await b('PATCH', '/cart/items/' + id, { qty: 9 })).status, 404);
    assert.equal((await b('DELETE', '/cart/items/' + id)).status, 404);
    // Bad options are refused with a reason.
    assert.equal((await a('POST', '/cart/items', { productUuid: flex.productUuid, qty: 1 })).status, 422);
    assert.equal((await a('POST', '/cart/items', { productUuid: 'nope', qty: 1 })).status, 404);
  } finally { s.close(); }
});

test('print studio details and quantity are saved; price is recomputed on the server', async () => {
  const db = fakeDb();
  const { s, call } = await server(db);
  try {
    const a = call(issueGuestToken());
    const vc = byTitle('Visiting Card');
    const { body: { cartItemUuid } } = await a('POST', '/cart/items', { productUuid: vc.productUuid, qty: 100 });
    assert.equal((await a('PATCH', '/cart/items/' + cartItemUuid, { qty: 10 })).status, 422); // below minimum
    await a('PATCH', '/cart/items/' + cartItemUuid, { qty: 200, print: { fields: { name: 'Sanju', phone: '9372333633' }, notes: 'Gold text' } });
    const line = (await a('GET', '/cart/items/' + cartItemUuid)).body;
    assert.equal(line.options.qty, 200);
    assert.equal(line.print.fields.name, 'Sanju');
    assert.equal(line.price.total, 300);
  } finally { s.close(); }
});

test('guest confirms by browser ID, then registering attaches everything to one customer', async () => {
  const db = fakeDb();
  const { s, call } = await server(db);
  try {
    const token = issueGuestToken();
    const a = call(token);
    await a('POST', '/cart/items', { productUuid: byTitle('Visiting Card').productUuid, qty: 100 });
    await a('POST', '/cart/items', { productUuid: byTitle('Letterhead').productUuid, qty: 50 });
    const attemptId = 'attempt-1234567890ab';
    const confirmed = await a('POST', '/cart/confirm', { attemptId });
    assert.equal(confirmed.status, 201);
    assert.match(confirmed.body.orderNumber, /^SK-\d{6}-[A-Z2-9]{5}$/);
    assert.equal(confirmed.body.estimate, 150);
    assert.equal(confirmed.body.needsQuote, true);
    assert.match(confirmed.body.whatsappText, /price to confirm/);
    // Retrying the same attempt returns the same order.
    const again = await a('POST', '/cart/confirm', { attemptId });
    assert.equal(again.status, 200);
    assert.equal(again.body.orderNumber, confirmed.body.orderNumber);
    let cart = (await a('GET', '/cart')).body;
    assert.equal(cart.items.length, 0);
    assert.equal(cart.orders.length, 1);
    assert.equal(cart.customer, null);
    // New line after the order, then register.
    await a('POST', '/cart/items', { productUuid: byTitle('Visiting Card').productUuid, qty: 100 });
    const reg = await a('POST', '/customer', { name: 'Asha', mobile: '+91 98765 43210' });
    assert.equal(reg.status, 200);
    assert.equal(reg.body.customer.mobile, '98******10');
    assert.deepEqual(reg.body.linked, { cartItems: 3, orders: 1 });
    const customer = db.data.get('customers')[0];
    assert.ok(db.data.get('cart_items').every((r) => r.customerUuid === customer.customerUuid));
    assert.equal(db.data.get('cart_orders')[0].customer.mobile, '9876543210');
    // A second browser with the same mobile joins the same customer but sees only its own cart.
    const b = call(issueGuestToken());
    await b('POST', '/customer', { name: 'Someone', mobile: '9876543210' });
    assert.equal(db.data.get('customers').length, 1);
    assert.equal(db.data.get('customers')[0].name, 'Asha'); // never overwritten by another browser
    cart = (await b('GET', '/cart')).body;
    assert.equal(cart.items.length, 0);
    assert.equal(cart.orders.length, 0);
    assert.equal((await b('POST', '/cart/confirm', { attemptId: 'attempt-other-000000' })).status, 422); // empty
  } finally { s.close(); }
});

test('refuses the MIS database unless website collections are prefixed, and then writes only web_ names', async () => {
  const mis = fakeDb('MISSK');
  let srv = await server(mis, {});
  try {
    assert.equal((await srv.call(issueGuestToken())('GET', '/cart')).status, 503);
  } finally { srv.s.close(); }
  srv = await server(mis, { SK_COLLECTION_PREFIX: 'web_' });
  try {
    const a = srv.call(issueGuestToken());
    await a('POST', '/cart/items', { productUuid: byTitle('Visiting Card').productUuid, qty: 100 });
    await a('POST', '/customer', { name: 'Asha', mobile: '9876543210' });
    await a('POST', '/cart/confirm', { attemptId: 'attempt-1234567890ab' });
    assert.ok([...mis.touched].length > 0);
    assert.ok([...mis.touched].every((n) => n.startsWith('web_')), [...mis.touched].join());
  } finally { srv.s.close(); }
});

test('add-on options are kept, priced on the server and written on the order', async () => {
  const vc = byTitle('Visiting Card');
  assert.deepEqual(cleanOptions(vc, { qty: 100, addons: { 'o-sides': ['s2', 'junk'], 'o-ghost': 'x' } }), { qty: 100, addons: { 'o-sides': ['s2'] } });
  const db = fakeDb();
  const { s, call } = await server(db);
  try {
    const a = call(issueGuestToken());
    const { body: { cartItemUuid } } = await a('POST', '/cart/items', { productUuid: vc.productUuid, qty: 200, addons: { 'o-sides': 's2' } });
    const line = (await a('GET', '/cart/items/' + cartItemUuid)).body;
    assert.equal(line.price.total, 400);
    const { body } = await a('POST', '/cart/confirm', { attemptId: 'attempt-options-0001', name: 'Asha', mobile: '9876543210' });
    assert.equal(body.estimate, 400);
    assert.match(body.whatsappText, /\[Printing sides: Both sides\] x 200/);
    const saved = [...db.data.values()].flat().find((r) => r.orderNumber === body.orderNumber);
    assert.deepEqual(saved.lines[0].addons, ['Printing sides: Both sides']);
    assert.match(cartWhatsappText(saved), /Both sides/);
  } finally { s.close(); }
});

test('a failed index build does not take the cart down', async () => {
  const db = fakeDb();
  const original = db.collection;
  db.collection = (name) => ({ ...original(name), createIndex: async () => { throw Object.assign(new Error('Index with name: mobile_1 already exists with different options'), { codeName: 'IndexOptionsConflict', code: 85 }); } });
  const logged = [];
  const error = console.error;
  console.error = (...args) => logged.push(args.join(' '));
  const { s, call } = await server(db);
  try {
    const a = call(issueGuestToken());
    const added = await a('POST', '/cart/items', { productUuid: byTitle('Visiting Card').productUuid, qty: 100 });
    assert.equal(added.status, 201);
    assert.equal((await a('GET', '/cart')).status, 200);
    assert.ok(logged.some((l) => /indexes not ready.*IndexOptionsConflict/.test(l)));
  } finally { s.close(); console.error = error; }
});

test('a database failure tells the browser a short reason code, never the message', async () => {
  assert.equal(cartFailureReason(Object.assign(new Error('not authorized on MISSK to execute command { insert: "web_cart_items" }'), { code: 13, codeName: 'Unauthorized' })), 'database_read_only');
  assert.equal(cartFailureReason(Object.assign(new Error('you are over your space quota, using 513 MB of 512 MB'), { code: 8000 })), 'database_full');
  assert.equal(cartFailureReason(Object.assign(new Error('cannot create a new collection -- already using 511 collections of 500'), { code: 8000, codeName: 'AtlasError' })), 'database_collection_limit');
  assert.equal(cartFailureReason(Object.assign(new Error('x'), { name: 'MongoServerSelectionError' })), 'database_offline');
  assert.equal(cartFailureReason(Object.assign(new Error('E11000'), { code: 11000 })), 'duplicate_key');
  assert.equal(cartFailureReason(new TypeError('boom')), 'server_TypeError');

  const db = fakeDb();
  const original = db.collection;
  db.collection = (name) => ({ ...original(name), insertOne: async () => { throw Object.assign(new Error('not authorized on MISSK to execute command'), { code: 13, codeName: 'Unauthorized' }); } });
  const error = console.error;
  console.error = () => {};
  const { s, call } = await server(db);
  try {
    const a = call(issueGuestToken());
    // The reported case: an unpriced ("Ask for price") item, quantity 1.
    const added = await a('POST', '/cart/items', { productUuid: byTitle('Letterhead').productUuid, qty: 1 });
    assert.equal(added.status, 503);
    assert.equal(added.body.reason, 'database_read_only');
    assert.doesNotMatch(JSON.stringify(added.body), /MISSK|authorized/);
  } finally { s.close(); console.error = error; }
});

test('an unpriced item at quantity 1 goes into the cart', async () => {
  const db = fakeDb();
  const { s, call } = await server(db);
  try {
    const a = call(issueGuestToken());
    const added = await a('POST', '/cart/items', { productUuid: byTitle('Letterhead').productUuid, qty: 1 });
    assert.equal(added.status, 201);
    const cart = await a('GET', '/cart');
    assert.equal(cart.body.items[0].price.priceOnRequest, true);
    assert.equal(cart.body.needsQuote, true);
  } finally { s.close(); }
});
