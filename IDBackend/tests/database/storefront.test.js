// The storefront against a real, disposable MongoDB (see real-database.test.js).
import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';
import test, { after, before } from 'node:test';
import mongoose from 'mongoose';
import { inputs } from '../helpers/storefrontFixture.js';

const uri = new URL(process.env.SK_TEST_MONGODB_URI || 'missing://');
if (!['127.0.0.1', 'localhost'].includes(uri.hostname) || uri.username) throw new Error('SK_TEST_MONGODB_URI must be a local test database without a login.');
const run = 'sktest_' + randomUUID().slice(0, 8), named = (n) => { const u = new URL(uri); u.pathname = '/' + n; return u.href; };
Object.assign(process.env, { JWT_SECRET: 'database-test-signing-key-0123456789', SK_COLLECTION_PREFIX: 'web_', MIS_CATALOGUE_ENABLED: '1', MIS_DATABASE_URI: named(run + '_mis'), PAYMENTS_ENABLED: 'false' });
const { createStoreApp } = await import('../../app.js');
const { installCollectionPrefix } = await import('../../utils/collectionPrefix.mjs');
const { default: User, hashUserPassword } = await import('../../models/User.js');
const { generateToken } = await import('../../utils/authMiddleware.js');

let server, base, tokens, hit = 0;
const db = () => mongoose.connection.db;
async function call(method, path, body, { auth, guest, share, status = 200, raw = false } = {}) {
  const res = await fetch(base + path, { method, body: body === undefined ? undefined : JSON.stringify(body), headers: { 'content-type': 'application/json', 'x-forwarded-for': `10.9.${hit >> 8}.${hit++ & 255}`,
    ...(auth && { authorization: 'Bearer ' + tokens[auth] }), ...(guest && { 'x-sk-guest': guest }), ...(share && { 'x-sk-share': share }) } });
  const data = raw ? Buffer.from(await res.arrayBuffer()) : await res.text();
  assert.equal(res.status, status, `${method} ${path} ${String(data).slice(0, 300)}`);
  if (raw) return data;
  try { return JSON.parse(data); } catch { return data; }
}
const newGuest = async () => (await call('POST', '/api/platform/guest-session', {}, { status: 201 })).token;
const byCode = async (code) => (await call('GET', '/api/storefront/catalogue?q=' + code)).items[0];

before(async () => {
  await mongoose.connect(named(run), { dbName: run, autoIndex: false, autoCreate: false });
  installCollectionPrefix(mongoose.connection);
  const mis = mongoose.connection.getClient().db(run + '_mis'), f = inputs();
  await mis.collection('itemgroups').insertMany(f.groups);
  await mis.collection('items').insertMany([...f.items, f.weddingParent]);
  await mis.collection('ratecards').insertMany(f.rateCards);
  await mis.collection('item_web_profiles').insertMany(f.webProfiles);
  const people = await User.insertMany([['owner', 'admin', {}], ['ravi', 'manager', { canManageLeads: true, canManageOrders: true }], ['press', 'staff', { canManageOrders: true }]].map(([User_name, role, permissions], i) => ({ User_name, role, permissions, Password: hashUserPassword('x'.repeat(16)), Mobile_number: 9876500001 + i, isActive: true })));
  tokens = Object.fromEntries(people.map((u) => [u.User_name, generateToken({ id: u._id, username: u.User_name, role: u.role })])); tokens.ids = Object.fromEntries(people.map((u) => [u.User_name, String(u._id)]));
  server = createStoreApp().listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  base = 'http://127.0.0.1:' + server.address().port;
});
after(async () => {
  await new Promise((r) => server.close(r));
  const client = mongoose.connection.getClient();
  const names = (await client.db(run).listCollections().toArray()).map((c) => c.name);
  assert.deepEqual(names.filter((n) => !n.startsWith('web_')), [], 'only website collections were written');
  assert.deepEqual((await client.db(run + '_mis').listCollections().toArray()).map((c) => c.name).sort(), ['item_web_profiles', 'itemgroups', 'items', 'ratecards'], 'MIS was not written to');
  await client.db(run).dropDatabase(); await client.db(run + '_mis').dropDatabase();
  await Promise.all(mongoose.connections.map((c) => c.close()));
});

test('pages, old addresses, and staff areas that stay closed', async () => {
  assert.equal((await call('GET', '/api/storefront/config')).whatsapp, '919372333633');
  const card = await byCode('508'), id = card.url.split('/').pop();
  assert.equal((await call('GET', '/api/storefront/products/' + id)).product.code, 'M 508');
  assert.equal((await call('GET', '/api/storefront/products/' + card.id)).redirect, card.url);
  await call('GET', '/api/storefront/products/nothing-here', undefined, { status: 404 });
  const add = (await call('GET', '/api/mis-catalogue/products?q=add')).result[0];
  await call('GET', '/api/storefront/products/' + add.productUuid, undefined, { status: 410 });
  for (const path of ['/settings', '/products', '/prices', '/marketing', '/data-check']) { await call('GET', '/api/workspace/storefront' + path, undefined, { status: 401 }); await call('GET', '/api/workspace/storefront' + path, undefined, { auth: 'press', status: ['/products', '/marketing'].includes(path) ? 200 : 403 }); }
  const check = await call('GET', '/api/workspace/storefront/data-check', undefined, { auth: 'owner' }); assert.ok(check.checks.length > 10 && check.checks.every((c) => Number.isInteger(c.count)));
  const numbers = await call('GET', '/api/workspace/storefront/marketing', undefined, { auth: 'press' }); assert.ok(!('revenuePaise' in numbers.totals)); // production staff see visits, never money
  const map = await call('GET', '/sitemap.xml');
  assert.match(map, /<loc>https:\/\/www\.sanjusk\.in\/shop\/wedding-cards<\/loc>/); assert.match(map, new RegExp('/catalogue/' + card.id)); assert.doesNotMatch(map, /gondia\/<|laser-cut|\/shop\/wedding-cards\/sk-/);
  assert.match(await call('GET', '/sitemap-images.xml'), /<image:loc>https:\/\/res\.cloudinary\.com/);
});

test('price check: held, proposed by a manager, approved by the owner, undone when MIS changes', async () => {
  const at = '/api/workspace/storefront/prices';
  const list = await call('GET', at, undefined, { auth: 'owner' }), row = list.rows.find((r) => r.code === 'M 506');
  assert.equal(list.waiting, 7); // six cards and the bill book
  assert.equal((await byCode('506')).price, null);
  const old = (await call('GET', '/api/mis-catalogue/products?q=506')).result[0];
  assert.deepEqual([old.priceOnRequest, old.priceHeld], [true, true]); // the older API agrees
  const send = (decision, extra, opts) => call('POST', `${at}/${row.productUuid}`, { decision, fingerprint: row.fingerprint, correctedSource: 7.3, ...extra }, opts);
  await send('corrected', {}, { auth: 'ravi', status: 403 });
  await send('proposed', { note: 'per 100' }, { auth: 'ravi' });
  assert.equal((await byCode('506')).price, null);
  await send('corrected', { fingerprint: 'stale' }, { auth: 'owner', status: 409 });
  assert.equal((await send('corrected', {}, { auth: 'owner' })).row.state, 'corrected');
  assert.equal((await byCode('506')).price, 8.03);
  const { estimate } = await call('POST', '/api/storefront/estimate', { productUuid: row.productUuid, qty: 500, selected: ['card'] });
  assert.equal(estimate.totalPaise, 401500);
  const mis = mongoose.connection.getClient().db(run + '_mis').collection('items');
  assert.equal((await mis.findOne({ Item_uuid: 'i-wed' })).weddingCardVariants.find((v) => v.code === '506').originalPrice, 730);
  assert.match(await call('GET', at + '.csv', undefined, { auth: 'owner' }), /M 506.*Correction approved,owner/);
});

test('product details, bulk edits, photos by file name, and undo', async () => {
  const at = '/api/workspace/storefront', ids = [(await byCode('508')).id, (await byCode('509')).id, (await byCode('511')).id];
  const { batch } = await call('POST', at + '/products/bulk', { ids, change: { attributes: { language: 'Marathi', laserCut: true } } }, { auth: 'owner' });
  await call('PUT', `${at}/products/${ids[0]}`, { name: 'Ganesh Gate', attributes: { language: 'Marathi, Hindi', laserCut: true } }, { auth: 'owner' });
  assert.equal((await call('GET', '/api/storefront/catalogue?language=marathi')).total, 3);
  assert.match((await byCode('508')).url, /ganesh-gate-/);
  assert.equal((await call('GET', '/api/storefront/pages/laser-cut-wedding-cards')).indexable, true);
  await db().collection('assets').insertOne({ _id: 'f'.repeat(64), assetUuid: randomUUID(), originalUrl: 'https://res.cloudinary.com/demo/image/upload/v2/m508.jpg', visibility: 'public', status: 'active', resourceType: 'image', width: 900, height: 1200 });
  const asset = await db().collection('assets').findOne({});
  const { matches } = await call('POST', at + '/photos/match', { names: ['M-508.jpg', 'IMG_1.jpg'] }, { auth: 'owner' });
  assert.deepEqual([matches[0].match.productUuid, matches[1].match], [ids[0], null]);
  const put = await call('POST', at + '/photos/assign', { photos: [{ product: ids[0], assetUuid: asset.assetUuid, role: 'front' }] }, { auth: 'owner' });
  assert.equal((await byCode('508')).image.url, asset.originalUrl);
  assert.equal((await call('GET', '/api/mis-catalogue/products/' + ids[0])).result.images[0], asset.originalUrl);
  await call('POST', at + '/photos/assign', { photos: [{ product: ids[1], assetUuid: randomUUID() }] }, { auth: 'owner', status: 422 });
  await call('POST', `${at}/batches/${put.batch}/undo`, {}, { auth: 'owner' }); assert.equal((await byCode('508')).image, null);
  await call('POST', `${at}/batches/${put.batch}/undo`, {}, { auth: 'owner', status: 422 });
  await call('POST', `${at}/batches/${batch}/undo`, {}, { auth: 'owner' }); assert.equal((await call('GET', '/api/storefront/catalogue?language=marathi')).total, 0);
  await call('PUT', `${at}/products/${ids[2]}`, { visibility: 'hidden' }, { auth: 'owner' });
  assert.equal((await call('GET', '/api/storefront/catalogue?q=511')).total, 0);
});

test('settings: stale saves are refused, and an earlier version can come back', async () => {
  const at = '/api/workspace/storefront/settings', { settings } = await call('GET', at, undefined, { auth: 'owner' });
  await call('PUT', at, { revision: settings.revision, settings: { whatsapp: '9999988888', analytics: { searchConsole: 'abcdefghijklmnopqrstuvwxyz' } } }, { auth: 'owner' });
  assert.equal((await call('GET', '/api/storefront/config')).whatsapp, '919999988888');
  assert.equal((await call('GET', '/api/storefront/verification')).google, 'abcdefghijklmnopqrstuvwxyz');
  await call('PUT', at, { revision: settings.revision, settings: { whatsapp: '' } }, { auth: 'owner', status: 409 });
  await call('PUT', at, { revision: 1, settings: { whatsapp: '8888877777' } }, { auth: 'owner' });
  const back = await call('POST', at + '/restore', { to: 1, revision: 2 }, { auth: 'owner' });
  assert.deepEqual([back.settings.whatsapp, back.settings.revision], ['919999988888', 3]);
  await call('PUT', at, { revision: 3, settings: { whatsapp: '12' } }, { auth: 'owner', status: 422 });
  const start = await call('POST', at + '/restore', { to: 0, revision: 3 }, { auth: 'owner' });
  assert.equal(start.settings.whatsapp, '', 'the starting settings are kept as a version too');
});

test('older leads join the pipeline once, and the change can be taken back exactly', async () => {
  const { planLeadMigration, applyLeadMigration, rollbackLeadMigration } = await import('../../platform/storefront/migrateLeads.js');
  const { prefixedDb } = await import('../../utils/collectionPrefix.mjs');
  const store = prefixedDb(db(), process.env), leads = store.collection('leads'), day = (n) => new Date(Date.UTC(2026, 0, n));
  const before = [{ phone: '919811100001', status: 'new', updatedAt: day(1) }, { phone: '9811100001', status: 'qualified', updatedAt: day(5) }, { phone: '919811100002', status: 'closed', updatedAt: day(2) }, { phone: 'abc', status: 'new', updatedAt: day(3) }].map((l) => ({ ...l, tag: 'old' }));
  await leads.insertMany(before);
  const plan = await planLeadMigration(store); assert.ok(plan.changes.length >= 4); assert.equal(await leads.countDocuments({ tag: 'old', stage: { $exists: true } }), 0, 'a dry run writes nothing');
  const { batch } = await applyLeadMigration(store), old = await leads.find({ tag: 'old' }).sort({ updatedAt: 1 }).toArray();
  assert.deepEqual(old.map((l) => [l.stage, l.openKey ?? null]), [['new', null], ['converted', null], ['new', null], ['interested', '9811100001']]);
  assert.equal((await applyLeadMigration(store)).changed, 0, 'running it twice changes nothing');
  await rollbackLeadMigration(store, batch);
  const again = await leads.find({ tag: 'old' }).sort({ updatedAt: 1 }).toArray(); assert.ok(again.every((l) => !('stage' in l) && !('openKey' in l) && !('leadUuid' in l)));
  await leads.deleteMany({ tag: 'old' }); await store.collection('lead_migrations').deleteMany({});
});

test('enquiries: contact needed, one open lead per number, even when sent twice at once', async () => {
  const card = await byCode('508'), body = { name: 'Asha', mobile: '98765 43210', products: [card.id], quantity: 300, city: 'Gondia', weddingDate: '2027-02-14', followUpConsent: true, stage: 'converted', assignedTo: 'x' };
  await call('POST', '/api/storefront/enquiries', { ...body, mobile: '' }, { status: 422 });
  const attemptId = 'attempt-enquiry-0001';
  await Promise.all([call('POST', '/api/storefront/enquiries', { ...body, attemptId }, { status: 201 }).catch(() => {}), ...Array.from({ length: 4 }, () => call('POST', '/api/storefront/enquiries', body).catch(() => {}))]);
  await call('POST', '/api/storefront/enquiries', { ...body, attemptId });
  const leads = await db().collection('leads').find({}).toArray();
  assert.deepEqual([leads.length, leads[0].stage, leads[0].enquiryCount, leads[0].products.length, leads[0].consent.followUp], [1, 'new', 5, 1, true]);
  await call('POST', '/api/leads', { phone: '9123456780', name: 'Old form', status: 'closed', assignedTo: tokens.ids.owner, notes: 'x' }, { status: 201 });
  assert.equal((await db().collection('leads').findOne({ phone: '919123456780' })).stage, 'new'); // a visitor cannot set staff fields
  await call('POST', '/api/leads', { message: 'no number' }, { status: 422 });

  const at = '/api/workspace/storefront/leads', id = leads[0].leadUuid;
  await call('POST', at + '/list', {}, { auth: 'press', status: 403 });
  await call('PATCH', `${at}/${id}`, { from: 'new', stage: 'quotation_sent', assignedTo: tokens.ids.ravi, followUpAt: new Date(Date.now() - 1000).toISOString(), note: 'Sent price' }, { auth: 'ravi' });
  await call('PATCH', `${at}/${id}`, { from: 'new', stage: 'lost' }, { auth: 'ravi', status: 409 });
  const due = await call('POST', at + '/list', { due: true }, { auth: 'ravi' });
  assert.deepEqual([due.leads.length, due.dueCount, due.leads[0].history.length >= 8], [1, 1, true]);
  await call('PATCH', `${at}/${id}`, { from: 'quotation_sent', stage: 'converted' }, { auth: 'ravi' });
  await call('POST', '/api/storefront/enquiries', body, { status: 201 }); // a new wedding later is a new lead
  assert.equal(await db().collection('leads').countDocuments({ phone: '919876543210' }), 2);
});

test('shortlists: private to the browser, shared by link, votes, and a link that can be stopped', async () => {
  const [a, b, aunt] = [await newGuest(), await newGuest(), await newGuest()], x = (await byCode('508')).id, y = (await byCode('509')).id, s = '/api/storefront/shortlists';
  const { list } = await call('POST', s + '/save', { product: x }, { guest: a }); await call('POST', s + '/save', { product: y, list: list.id }, { guest: a });
  assert.equal((await call('GET', s, undefined, { guest: b })).lists.length, 0);
  await call('PATCH', `${s}/${list.id}`, { name: 'Stolen' }, { guest: b, status: 404 });
  const { link } = await call('POST', `${s}/${list.id}/share`, {}, { guest: a }), share = link.split('#')[1];
  const seen = await call('GET', '/api/storefront/shared', undefined, { guest: aunt, share }); assert.deepEqual([seen.items.length, seen.owner, 'guestKey' in seen], [2, false, false]);
  await call('POST', '/api/storefront/shared/votes', { product: x, choice: 'yes', name: 'Aunty' }, { guest: aunt, share }); await call('POST', '/api/storefront/shared/votes', { product: x, choice: 'maybe', name: 'Aunty' }, { guest: aunt, share });
  assert.deepEqual((({ yes, maybe }) => [yes, maybe])((await call('GET', s, undefined, { guest: a })).lists[0].votes[x]), [0, 1]); // changing a vote is not two votes
  assert.equal(JSON.stringify(await db().collection('shortlists').find({}).toArray()).includes(share), false);
  await call('DELETE', `${s}/${list.id}/share`, undefined, { guest: a, status: 204 }); await call('GET', '/api/storefront/shared', undefined, { guest: aunt, share, status: 404 });
});

test('cart to production: request, price, approval, confirmation, payment', async () => {
  const guest = await newGuest(), card = await byCode('508'), at = '/api/workspace/cart-orders';
  await call('POST', '/api/shop/cart/items', { productUuid: card.id, qty: 300, selected: ['card', 'printing'], extras: ['foiling'], delivery: 'pickup' }, { guest, status: 201 });
  const cart = await call('GET', '/api/shop/cart', undefined, { guest });
  assert.equal(cart.items[0].price.total, 3360); assert.match(cart.items[0].price.addons.join(), /Foiling \(to be quoted\)/);
  const sent = await call('POST', '/api/shop/cart/confirm', { attemptId: 'attempt-journey-0001', name: 'Meera', mobile: '9000011111', delivery: { method: 'pickup' } }, { guest, status: 201 });
  const ref = sent.link.split('#')[1], status = (s = 200, r = ref) => call('POST', '/api/storefront/order-status', { ref: r }, { status: s });
  assert.equal((await status()).label, 'Enquiry received'); await status(404, ref.slice(0, -1) + (ref.endsWith('A') ? 'B' : 'A'));
  const { orderUuid } = (await call('POST', at + '/list', {}, { auth: 'owner' })).orders[0], step = (action, extra = {}, opts = {}) => call('POST', `${at}/${orderUuid}/journey`, { action, ...extra }, { auth: 'owner', ...opts });
  await call('PATCH', `${at}/${orderUuid}`, { from: 'new', stage: 'printing' }, { auth: 'press', status: 422 }); // no price agreed yet
  await step('quote', { finalPaise: 350000 }, { auth: 'press', status: 403 }); await step('confirm', {}, { status: 422 });
  await step('quote', { finalPaise: 350000, advancePaise: 100000 });
  assert.equal((await status()).canApproveQuote, true);
  const decide = (seen, s = 200) => call('POST', '/api/storefront/order-status/decision', { ref, kind: 'quotation', decision: 'approved', seen }, { status: s });
  await step('quote', { finalPaise: 340000 }); await decide(350000, 409); // the price on the customer's screen was old
  assert.equal((await decide(340000)).journey, 'quotation_approved'); await decide(340000, 409);
  assert.equal((await step('confirm')).journeyLabel, 'Order confirmed');
  await step('payment', { paise: 100000, method: 'upi' }); await step('payment', { paise: 999999 }, { status: 422 });
  const now = await status(); assert.deepEqual([now.journey, now.paidPaise, now.balancePaise], ['payment_received', 100000, 240000]);
  const press = await call('GET', `${at}/${orderUuid}`, undefined, { auth: 'press' }); assert.doesNotMatch(JSON.stringify(press), /paise|₹/i);
  await call('PATCH', `${at}/${orderUuid}`, { from: 'new', stage: 'printing' }, { auth: 'press' });
  await new Promise((r) => setTimeout(r, 150));
  assert.equal((await db().collection('leads').findOne({ phone: '919000011111' })).history[0].type, 'cart'); // the request became a lead
  const report = await call('GET', '/api/workspace/storefront/marketing', undefined, { auth: 'owner' });
  assert.deepEqual([report.totals.orders, report.totals.revenuePaise, report.totals.averageOrderPaise], [1, 100000, 340000]); assert.ok(report.catalogue.suspiciousPrices >= 6);
});

test('quotations: private PDF link, staff approval kept apart from the estimate', async () => {
  const card = await byCode('508'), made = await call('POST', '/api/storefront/quotations', { productUuid: card.id, qty: 300, selected: ['card'], contact: { name: 'आशा', mobile: '9876543210' } }, { status: 201 });
  const pdf = `/api/storefront/quotations/${made.pdf.split('/').pop()}.pdf`; assert.equal((await call('GET', pdf, undefined, { raw: true })).subarray(0, 5).toString(), '%PDF-');
  await call('GET', '/api/storefront/quotations/' + 'x'.repeat(24) + '.pdf', undefined, { status: 404 });
  const at = '/api/workspace/storefront/quotations', { quotations } = await call('POST', at + '/list', { search: '9876543210' }, { auth: 'owner' });
  const done = await call('POST', `${at}/${quotations[0].id}/approve`, { finalPaise: 225000, note: 'With envelope' }, { auth: 'owner' }); assert.deepEqual([done.status, done.estimatePaise, done.finalPaise], ['approved', 231000, 225000]);
});

test('WhatsApp webhook: signed only, once each, and one lead per customer', async () => {
  const secret = 'meta-secret'; await db().collection('confis').insertOne({ name: 'x', metaAppSecret: secret, metaPhoneNumberId: '1', metaAccessToken: 't', metaDisplayPhone: '919372333633', createdAt: new Date() });
  const body = JSON.stringify({ entry: [{ changes: [{ value: { metadata: { phone_number_id: '1' }, contacts: [{ wa_id: '919777766666', profile: { name: 'Kiran' } }], messages: [{ id: 'wamid.1', from: '919777766666', type: 'text', text: { body: 'Hello' } }] } }, { value: { metadata: { phone_number_id: '1' }, messages: [{ id: 'wamid.2', from: '919777766666', type: 'text', text: { body: 'Price?' } }] } }] }] });
  const post = (sig) => fetch(base + '/api/webhook', { method: 'POST', body, headers: { 'content-type': 'application/json', 'x-hub-signature-256': sig } }).then((r) => r.status), good = 'sha256=' + createHmac('sha256', secret).update(body).digest('hex');
  assert.equal(await post('sha256=' + '0'.repeat(64)), 401); assert.equal(await post(good), 200); assert.equal(await post(good), 200);
  await new Promise((r) => setTimeout(r, 400));
  assert.equal(await db().collection('messages').countDocuments({ conversationPhone: '919777766666' }), 2);
  const leads = await db().collection('leads').find({ phone: '919777766666' }).toArray(); assert.deepEqual([leads.length, leads[0].name, leads[0].source], [1, 'Kiran', 'whatsapp']);
});
