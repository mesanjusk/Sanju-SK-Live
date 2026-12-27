import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { buildCatalog, priceQuote } from '../utils/misCatalog.js';
import { relatedProducts } from '../utils/relatedProducts.js';
import { createShopCartRouter } from '../routes/shopCart.js';
import { issueGuestToken } from '../platform/designStore.js';
import { forMisInbox, orderForCustomer } from '../platform/storefront/journey.js';
import { normalizeMobile, cleanPrint, cleanOptions, cartWhatsappText, cleanLayout } from '../platform/shopCart.js';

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
// One item with two designs, and one with several photos but no designs.
const cloud = (name) => `https://res.cloudinary.com/x/image/upload/${name}.jpg`;
const letterhead = catalogValue.products.find((p) => p.title === 'Letterhead');
letterhead.designs = [{ designUuid: 'd-blue', name: 'Doctor Blue', code: 'LH-1', images: [cloud('blue-1'), cloud('blue-2')], imageAlts: [], templates: [] },
  { designUuid: 'd-red', name: 'Red', code: '', images: [cloud('red-1')], imageAlts: [], templates: [] }];
const byTitle = (t) => catalogValue.products.find((p) => p.title === t);

async function server(db, env = {}, deps = {}) {
  const app = express();
  app.use('/api/shop', createShopCartRouter({
    getDb: () => db, catalog: async () => catalogValue, env, ...deps,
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
  assert.deepEqual(p.layout, []);
});

test('editor layout keeps only known boxes with numbers in range', () => {
  const p = cleanPrint({
    fields: { brideName: 'Asha' },
    imageIndex: 2.7,
    layout: [
      { k: 'brideName', x: 40, y: 999, w: 1, size: 7.123, rot: 400, font: 'Cinzel', color: '#AA0000', bold: true, italic: 'yes', align: 'left', extra: 1 },
      { k: 'brideName', x: 1 },
      { k: 'bad key', x: 1 },
      null,
    ],
  });
  assert.equal(p.layout.length, 1);
  assert.deepEqual(p.layout[0], { k: 'brideName', x: 40, y: 150, w: 5, size: 7.12, rot: 180, font: 'Cinzel', color: '#aa0000', bold: true, italic: false, align: 'left' });
  assert.equal(p.imageIndex, 2);
  assert.equal(cleanPrint({ layout: Array.from({ length: 50 }, (_, i) => ({ k: 't' + i })) }).layout.length, 40);
});

test('shapes, photos, effects and pages are cleaned; links and unknown values are dropped', () => {
  const asset = '11111111-1111-4111-8111-111111111111';
  const p = cleanPrint({
    imageIndex: 3,
    pages: [{ img: 1, bg: 'url(x)' }, { img: 0, bg: '#FFEEDD', extra: 1 }],
    layout: [
      { k: 'item1', t: 'shape', s: 'star', x: 10, y: 20, w: 30, h: 999, color: '#FF0000', bw: 2, bc: 'red', op: 50, lock: true, url: 'http://x' },
      { k: 'item2', t: 'shape', s: '<svg>' },
      { k: 'item3', t: 'image', asset: 'https://evil.example/x.png' },
      { k: 'item4', t: 'image', asset, w: 40, h: 20, flip: true, p: 1 },
      { k: 'text1', fx: 'shadow', fxc: '#000000', ls: 5, lh: 9, u: true, p: 1 },
      { k: 'text2', fx: 'javascript', p: 4 },
    ],
  });
  assert.deepEqual(p.pages, [{ img: 1, bg: '' }, { img: 0, bg: '#ffeedd' }]);
  assert.equal(p.imageIndex, 1);
  assert.deepEqual(p.layout.map((b) => b.k), ['item1', 'item4', 'text1']);
  assert.deepEqual(p.layout[0], { k: 'item1', t: 'shape', s: 'star', x: 10, y: 20, w: 30, h: 300, rot: 0, op: 50, lock: true, bw: 2, bc: '#202020', color: '#ff0000' });
  assert.deepEqual(p.layout[1], { k: 'item4', t: 'image', asset, x: 50, y: 50, w: 40, h: 20, rot: 0, flip: true, p: 1 });
  assert.deepEqual([p.layout[2].fx, p.layout[2].ls, p.layout[2].lh, p.layout[2].u], ['shadow', 5, 3, true]);
  // Designs saved before pages existed.
  assert.deepEqual(cleanPrint({ imageIndex: 2 }).pages, [{ img: 2, bg: '' }]);
});

test('customer photos belong to one browser and one cart line, and reach the order', async () => {
  const db = fakeDb();
  let n = 0;
  const uploadCustomerPhoto = async () => { n += 1; return { public_id: 'c/' + n, asset_id: 'a' + n, version: 1, resource_type: 'image', type: 'upload', secure_url: `https://res.cloudinary.com/demo/image/upload/v1/c/${n}.jpg`, width: 800, height: 600, bytes: 9, format: 'jpg' }; };
  let file = { buffer: Buffer.from('x'), mimetype: 'image/jpeg', originalname: 'me.jpg' };
  const { s, call } = await server(db, {}, { uploadCustomerPhoto, parsePhoto: async () => file });
  try {
    const a = call(issueGuestToken()), b = call(issueGuestToken());
    const add = async (who) => '/cart/items/' + (await who('POST', '/cart/items', { productUuid: byTitle('Visiting Card').productUuid, qty: 100 })).body.cartItemUuid;
    const mine = await add(a), second = await add(a), theirs = await add(b);
    const photo = await a('POST', mine + '/photos');
    assert.equal(photo.status, 201);
    assert.deepEqual(Object.keys(photo.body), ['assetUuid', 'url', 'width', 'height', 'name']);
    assert.equal((await b('POST', mine + '/photos')).status, 404);
    file = { ...file, mimetype: 'image/svg+xml' };
    assert.equal((await a('POST', mine + '/photos')).status, 422);
    assert.equal(n, 1);

    const print = { layout: [{ k: 'item1', t: 'image', asset: photo.body.assetUuid }] };
    for (const [who, line, kept] of [[a, mine, 1], [a, second, 0], [b, theirs, 0]]) {
      assert.equal((await who('PATCH', line, { print })).status, 200);
      assert.equal((await who('GET', line)).body.print.layout.length, kept);
    }
    assert.deepEqual((await a('GET', mine)).body.photos.map((x) => x.url), [photo.body.url]);
    assert.deepEqual((await b('GET', theirs)).body.photos, []);

    await a('POST', '/cart/confirm', { attemptId: 'photo-attempt-0001' });
    const [order] = db.data.get('cart_orders');
    assert.deepEqual(order.lines.map((l) => l.photos.map((x) => x.url)), [[photo.body.url], []]);
  } finally { s.close(); }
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

test('a new order starts as an enquiry with its own status page, and half an address is refused', async () => {
  const db = fakeDb();
  const { s, call } = await server(db);
  try {
    const a = call(issueGuestToken()), contact = { attemptId: 'attempt-1234567890cd', name: 'Asha', mobile: '+91 98765 43210' };
    await a('POST', '/cart/items', { productUuid: byTitle('Visiting Card').productUuid, qty: 100 });
    assert.equal((await a('POST', '/cart/confirm', { ...contact, delivery: { method: 'delivery', city: 'Nagpur' } })).status, 422);
    const { body } = await a('POST', '/cart/confirm', { ...contact, delivery: { method: 'pickup' } });
    assert.equal(body.journey, 'enquiry');
    assert.match(body.whatsappText, /^Hello SK Digital, I confirmed order SK-/);
    const { orders } = (await a('GET', '/cart')).body;
    assert.deepEqual([orders[0].journey, orders[0].label], ['enquiry', 'Enquiry received']);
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

test('a location QR keeps only a safe https link and stays square', () => {
  const [ok, ...rest] = cleanLayout([{ k: 'q', t: 'qr', x: 50, y: 80, w: 20, h: 90, rot: 0, url: 'https://maps.app.goo.gl/abc123' }, { k: 'bad', t: 'qr', w: 20, url: 'javascript:alert(1)' }, { k: 'bad2', t: 'qr', w: 20, url: 'http://example.com/x' }]);
  assert.equal(ok.url, 'https://maps.app.goo.gl/abc123'); assert.equal(ok.h, ok.w); assert.equal(rest.length, 0);
});

test('a design is ordered as its own product, and the order names the item and the design', async () => {
  const db = fakeDb(), { s, call } = await server(db);
  const design = { ...byTitle('Visiting Card'), productUuid: '11111111-2222-5333-8444-555555555555', baseUuid: byTitle('Visiting Card').productUuid, baseTitle: 'Visiting Card',
    title: 'Visiting Card – Doctor Blue', designUuid: 'd-doc', designName: 'Doctor Blue', designCode: 'VC-1', images: [cloud('d1'), cloud('d2')], imagePlaceholder: false };
  catalogValue.byUuid.set(design.productUuid, design);
  try {
    const user = call(issueGuestToken(process.env));
    const line = (await user('POST', '/cart/items', { productUuid: design.productUuid, qty: 100, photo: 1, addons: { 'o-sides': ['s2'] }, designUuid: 'forged' })).body;
    const [row] = (await user('GET', '/cart')).body.items;
    assert.deepEqual([row.product.title, row.product.productUuid, row.design.label, row.product.image, row.price.total], ['Visiting Card', design.productUuid, 'Doctor Blue (VC-1)', cloud('d2'), 200]);
    assert.deepEqual((await user('GET', '/cart/items/' + line.cartItemUuid)).body.product.images, [cloud('d1'), cloud('d2')]);
    const done = (await user('POST', '/cart/confirm', { attemptId: 'design-attempt-00002' })).body;
    assert.match(done.whatsappText, /1\. Visiting Card, design Doctor Blue \(VC-1\).*Both sides.* x 100/);
    const order = db.data.get('cart_orders')[0];
    assert.deepEqual([order.lines[0].title, order.lines[0].design.designUuid, order.lines[0].images], ['Visiting Card', 'd-doc', [cloud('d1'), cloud('d2')]]);
    assert.match(forMisInbox(order).customer.instructions, /Visiting Card - Doctor Blue \(VC-1\) x 100/);
  } finally { catalogValue.byUuid.delete(design.productUuid); s.close(); }
});

test('an item saved with a design before designs were products: the chosen design and photo stay with the line, the studio and the order', async () => {
  const db = fakeDb(), { s, call } = await server(db);
  try {
    const user = call(issueGuestToken(process.env)), item = byTitle('Letterhead'), banner = byTitle('Star Flex Banner');
    const add = (body) => user('POST', '/cart/items', { productUuid: item.productUuid, qty: 100, ...body });
    const refused = await add({ designUuid: 'hidden-since' });
    assert.deepEqual([refused.status, refused.body.message], [422, 'This design is no longer available. Please choose another one.']);
    const line = (await add({ designUuid: 'd-blue', photo: 1, design: { name: 'forged' } })).body;
    await add({ designUuid: 'd-red', photo: 7 });
    await add({});
    // No designs on this item, but several photos: the photo is kept instead.
    Object.assign(banner, { images: [cloud('f1'), cloud('f2'), cloud('f3')], imagePlaceholder: false });
    await user('POST', '/cart/items', { productUuid: banner.productUuid, qty: 1, width: 4, height: 3, sizeUnit: 'ft', photo: 2 });
    const { items } = (await user('GET', '/cart')).body;
    assert.deepEqual(items.map((i) => i.design?.label), ['Doctor Blue (LH-1)', 'Red', undefined, 'Photo 3']);
    assert.deepEqual(items.map((i) => i.product.image), [cloud('blue-2'), cloud('red-1'), '', cloud('f3')]);
    const opened = (await user('GET', '/cart/items/' + line.cartItemUuid)).body;
    assert.deepEqual([opened.product.images, opened.design.photo], [[cloud('blue-1'), cloud('blue-2')], 1]);

    const done = (await user('POST', '/cart/confirm', { attemptId: 'design-attempt-00001' })).body;
    assert.match(done.whatsappText, /1\. Letterhead, design Doctor Blue \(LH-1\) x 100/);
    assert.match(done.whatsappText, /4\. Star Flex Banner, Photo 3 \(4 x 3 ft\)/);
    const order = db.data.get('cart_orders')[0];
    assert.deepEqual(order.lines.map((l) => l.images), [[cloud('blue-1'), cloud('blue-2')], [cloud('red-1')], [], [cloud('f1'), cloud('f2'), cloud('f3')]]);
    assert.deepEqual(orderForCustomer(order).lines.map((l) => [l.design, l.image]), [['Doctor Blue (LH-1)', cloud('blue-2')], ['Red', cloud('red-1')], ['', ''], ['Photo 3', cloud('f3')]]);
    assert.match(forMisInbox(order).customer.instructions, /Letterhead - Doctor Blue \(LH-1\) x 100/);
    assert.equal(forMisInbox({ ...order, lines: order.lines.slice(0, 1) }).title, 'Letterhead - Doctor Blue (LH-1)');
    assert.equal(forMisInbox({ ...order, lines: [] }).title, 'Website enquiry');
  } finally { s.close(); }
});
