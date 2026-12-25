// Runs the store API against a real, disposable MongoDB replica set.
//   SK_TEST_MONGODB_URI='mongodb://127.0.0.1:27017/?replicaSet=rs0' npm run test:database
// Every run creates and drops its own randomly named databases on this machine.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test, { after, before } from 'node:test';
import mongoose from 'mongoose';

const uri = new URL(process.env.SK_TEST_MONGODB_URI || 'missing://');
if (!['127.0.0.1', 'localhost'].includes(uri.hostname) || uri.username) {
  throw new Error('SK_TEST_MONGODB_URI must be a local test database without a login.');
}
const run = 'sktest_' + randomUUID().slice(0, 8);
const named = name => { const u = new URL(uri); u.pathname = '/' + name; return u.href; };
Object.assign(process.env, {
  JWT_SECRET: 'database-test-signing-key-0123456789', SK_COLLECTION_PREFIX: process.env.SK_COLLECTION_PREFIX ?? 'web_',
  MIS_CATALOGUE_ENABLED: '1', MIS_DATABASE_URI: named(run + '_mis'), PAYMENTS_ENABLED: 'false',
});

const { createStoreApp } = await import('../../app.js');
const { installCollectionPrefix, webCollection } = await import('../../utils/collectionPrefix.mjs');
const { initializeDatabase } = await import('../../platform/initialize.js');
const { default: User, hashUserPassword } = await import('../../models/User.js');
const { default: Listing } = await import('../../models/Listing.js');
const { default: Order } = await import('../../models/Order.js');
const { default: Category } = await import('../../models/Category.js');
const { default: Confi } = await import('../../models/Confi.js');
const { default: Message } = await import('../../models/Message.js');
const { default: Conversation } = await import('../../models/Conversation.js');
const { bumpCatalogCacheRevision, readCatalogCacheRevision } = await import('../../utils/catalogCacheRevision.js');
const { backfillListingSlugs } = await import('../../utils/productSeo.js');
const { weddingCard, PHOTO } = await import('../helpers/designFixture.js');

const ADMIN = { SK_ADMIN_NAME: 'owner', SK_ADMIN_MOBILE: '9876500000', SK_ADMIN_PASSWORD: 'test-password-16chars' };
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
let server, base, token, product, category, visitor = 0;

async function call(method, path, body, { auth = token, guest, status = 200 } = {}) {
  const response = await fetch(base + path, { method,
    headers: { 'content-type': 'application/json', 'x-forwarded-for': '10.1.' + (visitor >> 8) + '.' + (visitor++ & 255),
      ...(auth && { authorization: 'Bearer ' + auth }), ...(guest && { 'x-sk-guest': guest }) },
    body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await response.text();
  assert.equal(response.status, status, method + ' ' + path + ' ' + text.slice(0, 300));
  try { return JSON.parse(text); } catch { return text; }
}

before(async () => {
  // Same options as unified/start.mjs.
  await mongoose.connect(named(run), { dbName: run, autoIndex: false, autoCreate: false, serverSelectionTimeoutMS: 10000, maxPoolSize: 8 });
  installCollectionPrefix(mongoose.connection);
  const mis = mongoose.connection.getClient().db(run + '_mis');
  await mis.collection('itemgroups').insertOne({ Item_group_uuid: 'g', Item_group: 'Commercial Printing' });
  await mis.collection('items').insertOne({ Item_uuid: 'i-vc', Item_name: 'Visiting Card', Item_group: 'Commercial Printing' });
  await mis.collection('ratecards').insertOne({ rateCard_uuid: 'r', itemUuid: 'i-vc', pricingType: 'slab', minQty: 100, slabs: [{ minQty: 100, maxQty: 0, ratePerPiece: 1.5 }] });
  server = createStoreApp().listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  base = 'http://127.0.0.1:' + server.address().port;
});
after(async () => {
  await new Promise(resolve => server.close(resolve));
  const client = mongoose.connection.getClient();
  await client.db(run).dropDatabase();
  await client.db(run + '_mis').dropDatabase();
  await Promise.all(mongoose.connections.map(connection => connection.close()));
});

test('initialisation creates collections, indexes and one administrator, and can be repeated', async () => {
  const start = () => initializeDatabase({ db: mongoose.connection.db, models: Object.values(mongoose.models),
    User, hashUserPassword, expectedName: run, env: ADMIN });
  assert.equal((await start()).administratorCreated, true);
  const again = await start();
  assert.equal(again.administratorCreated, false);
  assert.equal(await User.countDocuments({}), 1);
  await assert.rejects(User.collection.insertOne({ Mobile_number: 9876500000 }), { code: 11000 });
});

test('accounts: sign in, legacy password upgrade, create, edit, delete', async () => {
  const wrong = await call('POST', '/api/users/login', { User_name: 'owner', Password: 'no' }, { auth: '' });
  assert.equal(wrong.status, 'invalid');
  const login = await call('POST', '/api/users/login', { User_name: 'owner', Password: ADMIN.SK_ADMIN_PASSWORD }, { auth: '' });
  assert.equal(login.role, 'admin');
  token = login.token;

  await User.collection.insertOne({ User_name: 'old', Password: 'plain-old', Mobile_number: 9876500001 });
  assert.equal((await call('POST', '/api/users/login', { User_name: 'old', Password: 'plain-old' }, { auth: '' })).role, 'viewer');
  assert.match((await User.collection.findOne({ User_name: 'old' })).Password, /^scrypt\$/);

  const staff = { User_name: 'maker', Mobile_number: '9876500002', Password: 'staff-password-1', role: 'staff' };
  assert.equal(await call('POST', '/api/users/addUser', staff), 'notexist');
  assert.equal(await call('POST', '/api/users/addUser', { ...staff, User_name: 'maker2' }), 'exist');
  await call('POST', '/api/users/addUser', { ...staff, Mobile_number: '9876500003', User_name: 'MAKER' }, { status: 409 });
  const { result } = await call('GET', '/api/users/GetUserList');
  assert.equal(result.length, 3);
  assert.ok(result.every(row => !('Password' in row)));
  const maker = result.find(row => row.User_name === 'maker');
  assert.ok(maker.User_uuid);
  assert.equal((await call('PUT', '/api/users/updateUser/' + maker._id, { role: 'production' })).result.role, 'production');
  await call('PUT', '/api/users/updateUser/' + maker._id, { role: 'staff' });
  await call('DELETE', '/api/users/DeleteUser/' + result.find(row => row.User_name === 'old').User_uuid, undefined, { status: 404 });
  await call('DELETE', '/api/users/' + result.find(row => row.User_name === 'old')._id);
  assert.equal(await User.countDocuments({}), 2);
});

test('catalogue: products, conditional edits, search visibility, slugs and cache revision', async () => {
  category = await Category.create({ name: 'Wedding', imageUrl: 'https://res.cloudinary.com/x/a.jpg' });
  assert.equal((await call('GET', '/api/categories'))[0].name, 'Wedding');
  product = await Listing.create({ title: 'Royal Card', category: category._id, price: 15, images: ['https://res.cloudinary.com/x/b.jpg'], published: true });
  assert.ok(product.productUuid && product.slug);
  await assert.rejects(Listing.create({ title: 'Copy', category: category._id, price: 1, productUuid: product.productUuid }), { code: 11000 });
  const page = await call('GET', '/api/listings?paged=1');
  assert.equal(page.total, 1);
  assert.equal(page.items[0]._id, String(product._id));
  for (const key of [product._id, product.slug, product.productUuid]) {
    assert.equal((await call('GET', '/api/listings/' + key)).title, 'Royal Card');
  }
  const path = '/api/listings/' + product._id;
  const master = { revision: 0, kind: 'physical', variants: [{ code: 'A5', name: 'A5', active: true, pricing: [{ minQty: 100, unitPricePaise: 1850 }] }] };
  assert.equal((await call('PUT', path + '/master', master)).revision, 1);
  await call('PUT', path + '/master', master, { status: 409 });
  const before = await readCatalogCacheRevision();
  const { indexable } = await call('GET', path + '/search-visibility');
  assert.equal((await call('PUT', path + '/search-visibility', { expected: indexable, indexable: false })).indexable, false);
  await call('PUT', path + '/search-visibility', { expected: indexable, indexable: false }, { status: 409 });
  assert.ok(await readCatalogCacheRevision() > before);
  assert.equal(await bumpCatalogCacheRevision(), await readCatalogCacheRevision());
  await Listing.collection.insertOne({ title: 'Old Card', category: category._id, price: 2, createdAt: new Date() });
  await backfillListingSlugs(Listing);
  assert.ok((await Listing.findOne({ title: 'Old Card' })).slug);
  await call('PUT', path + '/search-visibility', { expected: false, indexable: true });
  assert.match(await call('GET', '/sitemap-products.xml'), /<urlset/);
});

test('orders: enquiry, tracking, staff steps, task assignment, payments and lost-update protection', async () => {
  const saved = await call('POST', '/api/orders/enquiries', { productId: String(product._id), quantity: 100,
    customer: { name: 'Asha', phone: '9876543210' }, customization: {} }, { auth: '', status: 201 });
  const tracked = await call('POST', '/api/orders/track', saved, { auth: '' });
  assert.ok(tracked.order);
  await call('POST', '/api/orders/track', { ...saved, trackingToken: 'a'.repeat(64) }, { auth: '', status: 404 });
  const act = (action, value, status) => call('PATCH', '/api/orders/' + saved.orderRef, { action, value }, { status });
  await act('quotation', 250000);
  await act('workflow', 'design_in_progress');
  await act('submit_artwork', 'https://res.cloudinary.com/demo/image/upload/proof.jpg');
  const list = await call('GET', '/api/orders?reference=' + saved.orderRef);
  assert.equal(list.total, 1);
  assert.equal(list.result[0].workflowStatus, 'awaiting_approval');
  await call('POST', '/api/orders/artwork-decision', { ...saved, decision: 'approve', proofRevision: 99 }, { auth: '', status: 409 });
  await call('POST', '/api/orders/artwork-decision', { ...saved, decision: 'approve', proofRevision: 1 }, { auth: '' });
  await act('offline_payment', { amountPaise: 100000, reference: 'UTR-0001' });
  await act('offline_payment', { amountPaise: 100000, reference: 'UTR-0001' }, 409);
  const staff = await call('GET', '/api/orders/assignees');
  assert.ok(JSON.stringify(staff).includes('maker'));
  assert.ok(await call('GET', '/api/workspace/payments'));
  assert.ok(await call('GET', '/api/workspace/summary'));

  const [first, second] = await Promise.all([Order.findById(saved.orderRef), Order.findById(saved.orderRef)]);
  assert.equal(first.offlineCollectedPaise, 100000);
  assert.ok(first.orderUuid);
  first.quantity = 200; await first.save();
  second.quantity = 300;
  await assert.rejects(second.save(), { name: 'VersionError' });
});

test('leads, visitor statistics and settings', async () => {
  const lead = (await call('POST', '/api/leads', { name: 'Ravi', phone: '9000000000', productId: String(product._id), source: 'web' }, { auth: '', status: 201 })).result;
  assert.equal((await call('PUT', '/api/leads/' + lead._id, { status: 'contacted' })).result.status, 'contacted');
  assert.equal((await call('GET', '/api/leads')).total, 1);
  assert.match(JSON.stringify(await call('GET', '/api/leads/stats')), /contacted/);
  await call('DELETE', '/api/leads/' + lead._id);

  const { default: Visitor } = await import('../../models/Visitor.js');
  await Visitor.create({ visitorId: randomUUID(), sessionId: randomUUID(), event: 'pageview', path: '/catalogue', device: 'mobile' });
  assert.equal((await call('GET', '/api/analytics/summary')).today.unique, 1);
  assert.ok(await call('GET', '/api/analytics/insights?days=7'));

  const settings = (await call('POST', '/api/confi/add', { name: 'SK', phone: '911', metaAccessToken: 'secret-1' }, { status: 201 })).result;
  assert.equal(settings.savedSecrets.metaAccessToken, true);
  await call('PUT', '/api/confi/' + settings._id, { name: 'SK Digital', phone: '911', metaAccessToken: '' });
  assert.equal((await Confi.findById(settings._id)).metaAccessToken, 'secret-1');
  assert.equal((await call('GET', '/api/confi/GetConfiList', undefined, { auth: '' })).result[0].name, 'SK Digital');
});

test('WhatsApp: a repeated message is stored once and the inbox can be read and cleared', async () => {
  await Confi.updateOne({}, { $set: { metaPhoneNumberId: '555' } });
  const { default: AutoReply } = await import('../../models/AutoReply.js');
  await AutoReply.deleteMany({});
  const body = { entry: [{ changes: [{ value: { metadata: { phone_number_id: '555' }, contacts: [{ wa_id: '919', profile: { name: 'Meena' } }],
    messages: [{ id: 'wamid.1', from: '919', type: 'text', text: { body: 'hello (' } }] } }] }] };
  await call('POST', '/api/webhook', body, { auth: '' });
  await call('POST', '/api/webhook', body, { auth: '' });
  for (let i = 0; i < 40 && !await Message.countDocuments({}); i++) await wait(50);
  await wait(200);
  assert.equal(await Message.countDocuments({}), 1);
  assert.equal((await call('GET', '/api/inbox')).result[0].unreadCount, 1);
  assert.equal((await call('GET', '/api/inbox/919/messages')).result.length, 1);
  assert.equal((await Conversation.findOne({ phone: '919' })).unreadCount, 0);
  await call('DELETE', '/api/inbox/919');
  assert.equal(await Message.countDocuments({}), 0);
});

test('design studio: template, customer copy, revisions and a repeat-safe order', async () => {
  const productUuid = product.productUuid, document = weddingCard();
  await mongoose.connection.db.collection('assets').insertOne({ _id: 'photo', assetUuid: PHOTO, visibility: 'public', status: 'active', originalUrl: 'https://res.cloudinary.com/x/p.jpg' });
  const template = await call('POST', '/api/platform/templates', { productUuid, title: 'Card', document }, { status: 201 });
  await call('POST', '/api/platform/templates/' + template.templateUuid + '/publish', { revisionUuid: template.design.revisionUuid });
  const guest = (await call('POST', '/api/platform/guest-session', {}, { auth: '', status: 201 })).token;
  const own = { auth: '', guest };
  const draft = await call('POST', '/api/platform/products/' + productUuid + '/designs', {}, { ...own, status: 201 });
  const design = await call('GET', '/api/platform/designs/' + draft.designUuid, undefined, own);
  assert.equal(design.designUuid, draft.designUuid);
  const edit = { expectedRevision: 1, edits: { names: { text: 'Asha & Ravi' } } };
  await call('PATCH', '/api/platform/designs/' + draft.designUuid + '/customer', edit, own);
  await call('PATCH', '/api/platform/designs/' + draft.designUuid + '/customer', edit, { ...own, status: 409 });
  const order = { attemptId: 'database-attempt-01', productUuid, designUuid: draft.designUuid, quantity: 50, customer: { name: 'Asha', phone: '9876543210' } };
  const first = await call('POST', '/api/platform/orders', order, { ...own, status: 201 });
  const replay = await call('POST', '/api/platform/orders', order, own);
  assert.equal(replay.orderNumber, first.orderNumber);
  assert.equal(await Order.countDocuments({ orderNumber: first.orderNumber }), 1);
  assert.ok((await call('GET', '/api/platform/designs/' + draft.designUuid + '/revisions')).revisions.length >= 2);
  assert.ok((await call('GET', '/api/platform/dashboard')).counts);
});

test('MIS shop: read-only catalogue, saved cart and repeat-safe confirmation', async () => {
  const items = await call('GET', '/api/mis-catalogue/products', undefined, { auth: '' });
  const card = (items.products ?? items.items ?? items.result).find(row => row.title === 'Visiting Card');
  const guest = (await call('POST', '/api/platform/guest-session', {}, { auth: '', status: 201 })).token;
  const own = { auth: '', guest };
  await call('POST', '/api/shop/cart/items', { productUuid: card.productUuid, qty: 200 }, { ...own, status: 201 });
  assert.equal((await call('GET', '/api/shop/cart', undefined, own)).items.length, 1);
  await call('POST', '/api/shop/customer', { name: 'Asha', mobile: '9876543210' }, own);
  const first = await call('POST', '/api/shop/cart/confirm', { attemptId: 'cart-attempt-000001' }, { ...own, status: 201 });
  assert.equal((await call('POST', '/api/shop/cart/confirm', { attemptId: 'cart-attempt-000001' }, own)).orderNumber, first.orderNumber);
  const mis = mongoose.connection.getClient().db(run + '_mis');
  assert.equal((await mis.listCollections().toArray()).length, 3); // nothing was written to MIS

  // The studio sees the order, moves it on, and finds it again by stage, mobile and name.
  const list = (body = {}) => call('POST', '/api/workspace/cart-orders/list', body);
  const { orders, counts } = await list();
  assert.deepEqual([orders[0].orderNumber, orders[0].stage, counts.new], [first.orderNumber, 'new', 1]);
  const one = '/api/workspace/cart-orders/' + orders[0].orderUuid;
  assert.equal((await call('GET', one)).lines[0].options.qty, 200);
  assert.equal((await call('PATCH', one, { from: 'new', stage: 'designing', note: 'Started' })).history.length, 1);
  await call('PATCH', one, { from: 'new', stage: 'ready' }, { status: 409 });
  for (const [body, found] of [[{ stage: 'designing' }, 1], [{ stage: 'new' }, 0], [{ search: '98765 43210' }, 1], [{ search: 'ash' }, 1],
    [{ search: first.orderNumber.toLowerCase() }, 1], [{ search: 'nobody' }, 0], [{ before: '0'.repeat(24) }, 0]]) {
    assert.equal((await list(body)).orders.length, found, JSON.stringify(body));
  }
  const store = mongoose.connection.db.collection('cart_orders');
  const { _id, ...copy } = await store.findOne({ orderNumber: first.orderNumber });
  await store.insertMany(Array.from({ length: 24 }, (_, i) => ({ ...copy, orderUuid: randomUUID(), orderNumber: 'SK-TEST-' + i, idempotencyKey: 'copy-' + i })));
  const page = await list();
  const older = await list({ before: page.nextBefore });
  assert.deepEqual([page.orders.length, older.orders.length, older.nextBefore], [20, 5, null]);
});

test('starter invitations and wedding PDFs install once, inside transactions', async () => {
  const { publishStarterWeddingPdfs } = await import('../../../unified/starter-wedding-pdfs.mjs');
  await publishStarterWeddingPdfs(mongoose.connection);
  await publishStarterWeddingPdfs(mongoose.connection);
  assert.equal(await mongoose.connection.db.collection('einvite_themes').countDocuments({ type: 'PDF' }), 2);
  if (process.env.SK_COLLECTION_PREFIX) {
    const names = (await mongoose.connection.getClient().db(run).listCollections().toArray()).map(row => row.name);
    assert.deepEqual(names.filter(name => name !== webCollection(name)), []);
  }
});
