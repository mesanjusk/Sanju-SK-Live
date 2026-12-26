// Wedding websites in the shop: product, cart, free order, staff publishing, links.
// Against a real, disposable MongoDB (see real-database.test.js).
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import test, { after, before } from 'node:test';
import mongoose from 'mongoose';
import { inputs } from '../helpers/storefrontFixture.js';

const uri = new URL(process.env.SK_TEST_MONGODB_URI || 'missing://');
if (!['127.0.0.1', 'localhost'].includes(uri.hostname) || uri.username) throw new Error('SK_TEST_MONGODB_URI must be a local test database without a login.');
const run = 'sktest_' + randomUUID().slice(0, 8), named = (n) => { const u = new URL(uri); u.pathname = '/' + n; return u.href; };
Object.assign(process.env, { JWT_SECRET: 'database-test-signing-key-0123456789', AUTH_SECRET: 'website-test-secret', SK_COLLECTION_PREFIX: 'web_', MIS_CATALOGUE_ENABLED: '1', MIS_DATABASE_URI: named(run + '_mis'), PAYMENTS_ENABLED: 'false' });
const { createStoreApp } = await import('../../app.js');
const { installCollectionPrefix, prefixedDb } = await import('../../utils/collectionPrefix.mjs');
const { default: User, hashUserPassword } = await import('../../models/User.js');
const { generateToken } = await import('../../utils/authMiddleware.js');
const { ensureWebsiteIndexes, websiteUuid } = await import('../../platform/websites.js');
const { misProductMetadata } = await import('../../utils/misProductSeo.mjs');
const { publishStarterWebsites } = await import('../../../unified/starter-websites.mjs');

let server, base, tokens, designs, hit = 0;
const db = () => prefixedDb(mongoose.connection.db, process.env), sites = () => db().collection('einvite_invitations');
async function call(method, path, body, { auth, guest, cookie, status = 200 } = {}) {
  const res = await fetch(base + path, { method, body: body === undefined ? undefined : JSON.stringify(body), headers: { 'content-type': 'application/json', 'x-forwarded-for': `10.8.${hit >> 8}.${hit++ & 255}`,
    ...(auth && { authorization: 'Bearer ' + tokens[auth] }), ...(guest && { 'x-sk-guest': guest }), ...(cookie && { cookie }) } });
  const text = await res.text();
  assert.equal(res.status, status, `${method} ${path} ${text.slice(0, 300)}`);
  try { return JSON.parse(text); } catch { return text; }
}
const newGuest = async () => (await call('POST', '/api/platform/guest-session', {}, { status: 201 })).token;
/** What POST /api/shop-website (the E-Invite module) stores, and the cookie it sets. */
async function draft(theme, change = {}) {
  const raw = randomUUID(), now = new Date();
  const { insertedId } = await sites().insertOne({ slug: 'draft-' + raw.slice(0, 12), status: 'DRAFT', themeId: theme._id, customerEditorMode: 'SHOP_ORDER', draftSecretHash: createHash('sha256').update(raw + ':' + process.env.AUTH_SECRET).digest('hex'), brideName: '', groomName: '', weddingDate: new Date('2027-01-01'), createdAt: now, updatedAt: now, ...change });
  return { id: String(insertedId), _id: insertedId, cookie: `other=1; einv_draft_${insertedId}=${raw}` };
}

before(async () => {
  await mongoose.connect(named(run), { dbName: run, autoIndex: false, autoCreate: false });
  installCollectionPrefix(mongoose.connection);
  const mis = mongoose.connection.getClient().db(run + '_mis'), f = inputs();
  await mis.collection('itemgroups').insertMany(f.groups);
  await mis.collection('items').insertMany([...f.items, f.weddingParent]);
  await mis.collection('ratecards').insertMany(f.rateCards);
  await mis.collection('item_web_profiles').insertMany(f.webProfiles);
  const people = await User.insertMany([['owner', 'admin', {}], ['press', 'staff', { canManageOrders: true }], ['visitor', 'staff', { canManageOrders: false }]].map(([User_name, role, permissions], i) => ({ User_name, role, permissions, Password: hashUserPassword('x'.repeat(16)), Mobile_number: 9876500001 + i, isActive: true })));
  tokens = Object.fromEntries(people.map((u) => [u.User_name, generateToken({ id: u._id, username: u.User_name, role: u.role })]));
  assert.deepEqual(await ensureWebsiteIndexes(db()), []);
  assert.deepEqual(await ensureWebsiteIndexes(db()), [], 'repeat-safe');
  await publishStarterWebsites(db());
  server = createStoreApp().listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  base = 'http://127.0.0.1:' + server.address().port;
  designs = (await call('GET', '/api/mis-catalogue/products?category=wedding-websites')).result;
});
after(async () => {
  await new Promise((r) => server.close(r));
  const client = mongoose.connection.getClient();
  assert.deepEqual((await client.db(run).listCollections().toArray()).map((c) => c.name).filter((n) => !n.startsWith('web_')), [], 'only website collections were written');
  await client.db(run).dropDatabase(); await client.db(run + '_mis').dropDatabase();
  await Promise.all(mongoose.connections.map((c) => c.close()));
});

test('the first designs are added once, and staff changes stay', async () => {
  const themes = db().collection('einvite_themes');
  assert.equal(await themes.countDocuments({ type: 'WEBSITE', isPublished: true }), 7);
  await themes.updateOne({ slug: 'kamal' }, { $set: { name: 'Kamal pink' } });
  await db().collection('einvite_templates').deleteMany({ slug: 'bodhi-classic' });
  assert.deepEqual(await publishStarterWebsites(db()), { skipped: true });
  assert.equal((await themes.findOne({ slug: 'kamal' })).name, 'Kamal pink');
  assert.equal(await db().collection('einvite_templates').countDocuments({}), 6);
});

test('designs are products next to the wedding cards, and other products are untouched', async () => {
  const { result: categories } = await call('GET', '/api/mis-catalogue/categories'), at = categories.findIndex((c) => c.slug === 'wedding-websites');
  assert.match(categories[at - 1].name, /wedding card/i);
  assert.equal(designs.length, 7);
  const [first] = designs;
  assert.deepEqual([first.title, first.kind, first.startingPrice, first.images[0], first.website.previewUrl], ['Rajwada wedding website', 'website', 0, '/invite-designs/rajwada-shop.webp', '/preview/rajwada']);
  assert.equal(first.productUuid, websiteUuid(first.website.themeId));
  const all = (await call('GET', '/api/mis-catalogue/products?limit=100')).result;
  assert.deepEqual(all.slice(-7).map((p) => p.kind), Array(7).fill('website'), 'after every MIS product');
  assert.ok((await call('GET', '/sitemap.xml')).includes('/catalogue/' + first.productUuid));
  const seo = misProductMetadata((await call('GET', '/api/mis-catalogue/seo-product/' + first.productUuid)).result, 'https://www.sanjusk.in', 'SK');
  assert.match(seo.description, /palace arch/); assert.deepEqual(seo.openGraph.images, ['https://www.sanjusk.in/invite-designs/rajwada-shop.webp']);
  // The newer shop pages and the price check only know MIS products.
  assert.equal((await call('GET', '/api/workspace/storefront/prices', undefined, { auth: 'owner' })).rows.some((r) => r.productUuid === first.productUuid), false);
  assert.equal(websiteUuid('64b000000000000000000001'), 'd4dafc93-b813-5abb-add0-439b89d198dc'); // also in modules/einvite/src/lib/shop-links.test.ts
});

test('order, fill in, publish, share, pause', async () => {
  const guest = await newGuest(), other = await newGuest(), theme = await db().collection('einvite_themes').findOne({ slug: 'rajwada' }), product = designs[0];
  const mine = await draft(theme), own = { guest, cookie: mine.cookie };
  const add = (body, options) => call('POST', '/api/shop/cart/items', { productUuid: product.productUuid, qty: 500, ...body }, options);
  // Only the browser that started a website can order it, once.
  assert.equal((await add({}, { ...own, status: 422 })).message, 'Start the website again.');
  await add({ invitationId: mine.id }, { guest: other, status: 422 });
  await add({ invitationId: mine.id }, { guest: other, cookie: `einv_draft_${mine.id}=wrong`, status: 422 });
  await call('POST', '/api/shop/cart/items', { productUuid: designs[1].productUuid, invitationId: mine.id }, { ...own, status: 422 });
  const line = await add({ invitationId: mine.id }, { ...own, status: 201 });
  assert.match((await add({ invitationId: mine.id }, { ...own, status: 422 })).message, /already in your cart/);

  let cart = await call('GET', '/api/shop/cart', undefined, own);
  assert.deepEqual([cart.items[0].options, cart.items[0].price.total, cart.subtotal, cart.needsQuote], [{ qty: 1 }, 0, 0, false]);
  assert.deepEqual(cart.items[0].website, { names: '', date: '', editUrl: `/design/${mine.id}?edit=1` });
  assert.equal((await call('GET', '/api/shop/cart', undefined, { guest })).items[0].website.editUrl, '', 'no editing without the private cookie');

  // The customer switches to another design in the editor, and fills it in.
  const kamal = await db().collection('einvite_themes').findOne({ slug: 'kamal' });
  await sites().updateOne({ _id: mine._id }, { $set: { themeId: kamal._id, brideName: 'Asha', groomName: 'Rohit', slug: 'asha' } } /* the editor names a draft after the first name typed */);
  cart = await call('GET', '/api/shop/cart', undefined, own);
  assert.equal(cart.items[0].product.productUuid, websiteUuid(String(kamal._id)));
  assert.equal(cart.items[0].website.names, 'Asha & Rohit');

  const order = await call('POST', '/api/shop/cart/confirm', { attemptId: 'website-attempt-0001', name: 'Asha', mobile: '9000022222' }, { ...own, status: 201 });
  assert.deepEqual([order.journey, order.estimate, order.needsQuote], ['order_confirmed', 0, false]);
  assert.match(order.whatsappText, /website: free/);
  assert.equal((await sites().findOne({ _id: mine._id })).orderNumber, order.orderNumber);
  assert.equal((await call('GET', '/api/shop/cart', undefined, own)).orders[0].free, true);
  const ref = order.link.split('#')[1], status = (cookie) => call('POST', '/api/storefront/order-status', { ref }, { cookie });
  assert.deepEqual((await status(mine.cookie)).websites, [{ names: 'Asha & Rohit', state: 'draft', url: '', editUrl: `/design/${mine.id}?edit=1` }]);
  assert.deepEqual([(await status()).websites[0].editUrl, (await status()).free], ['', true]);

  // Staff check it, then publish.
  const listed = (await call('POST', '/api/workspace/cart-orders/list', {}, { auth: 'owner' })).orders[0], at = '/api/workspace/cart-orders/' + listed.orderUuid;
  assert.equal(listed.free, true);
  const step = (action, options) => call('POST', at + '/website', { cartItemUuid: line.cartItemUuid, action }, { auth: 'press', ...options });
  await step('publish', { auth: 'visitor', status: 403 });
  await step('publish', { auth: undefined, status: 401 });
  await step('links', { status: 422 });
  assert.match((await step('publish', { status: 422 })).message, /date is not set/);
  await sites().updateOne({ _id: mine._id }, { $set: { weddingDate: new Date('2027-02-14'), customerEventDateConfirmedAt: new Date(), venueName: 'Royal Lawn' } });
  const photos = db().collection('einvite_media');
  await photos.insertMany([{ invitationId: mine._id, isAuto: true, url: 'sample' }, { invitationId: mine._id, isAuto: false, url: 'own' }]);
  await db().collection('einvite_rsvps').insertMany([{ invitationId: mine._id, status: 'ACCEPTED', guestCount: 4 }, { invitationId: mine._id, status: 'DECLINED', guestCount: 1 }]);
  const seen = (await call('GET', at, undefined, { auth: 'press' })).lines[0].website;
  assert.deepEqual([seen.names, seen.date, seen.venue, seen.photos, seen.samplePhotos, seen.problems, seen.replies], ['Asha & Rohit', '2027-02-14', 'Royal Lawn', 1, 1, [], { yes: 1, people: 4, maybe: 0, no: 1 }]);

  const live = await step('publish');
  assert.deepEqual([live.stage, live.lines[0].website.state, live.links.url], ['delivered', 'published', 'https://www.sanjusk.in/invite/asha-rohit']);
  assert.deepEqual((await photos.find({ invitationId: mine._id }).toArray()).map((p) => p.url), ['own'], 'guests never see sample photos');
  assert.deepEqual(await step('links'), live.links, 'the same links every time');
  const site = await sites().findOne({ _id: mine._id }), editToken = live.links.editUrl.split('/e/')[1];
  assert.equal(site.guestEditTokenHash, createHash('sha256').update(editToken + ':' + process.env.AUTH_SECRET).digest('hex'), 'the private link opens this website');
  assert.equal((await db().collection('einvite_phone_links').findOne({ invitationId: mine._id })).phone, '+919000022222');
  assert.equal((await status()).websites[0].url, '/invite/asha-rohit');

  const paused = await step('pause');
  assert.deepEqual([paused.stage, paused.lines[0].website.state, paused.lines[0].website.url], ['designing', 'paused', '']);
  assert.equal((await step('publish')).links.url, live.links.url, 'the same address after a pause');
  assert.equal((await call('GET', at, undefined, { auth: 'owner' })).history.filter((h) => /Website p/.test(h.note)).length, 3);

  // A second couple with the same names gets another address, and never the first one's site.
  const twin = await draft(kamal, { brideName: 'Asha', groomName: 'Rohit', customerEventDateConfirmedAt: new Date() }), guest2 = await newGuest();
  const line2 = await call('POST', '/api/shop/cart/items', { productUuid: websiteUuid(String(kamal._id)), invitationId: twin.id }, { guest: guest2, cookie: twin.cookie, status: 201 });
  await call('POST', '/api/shop/cart/confirm', { attemptId: 'website-attempt-0002' }, { guest: guest2, cookie: twin.cookie, status: 201 });
  const orderUuid = (await call('POST', '/api/workspace/cart-orders/list', {}, { auth: 'owner' })).orders[0].orderUuid;
  const second = await call('POST', `/api/workspace/cart-orders/${orderUuid}/website`, { cartItemUuid: line2.cartItemUuid, action: 'publish' }, { auth: 'owner' });
  assert.notEqual(second.links.url, live.links.url); assert.match(second.links.url, /\/invite\/asha-rohit-/);
  await call('POST', `/api/workspace/cart-orders/${orderUuid}/website`, { cartItemUuid: line.cartItemUuid, action: 'pause' }, { auth: 'owner', status: 404 });
});

test('a price set later applies to new orders, and hiding removes the designs', async () => {
  const at = '/api/workspace/storefront/settings', save = async (websites) => { const { settings: { revision, ...settings } } = await call('GET', at, undefined, { auth: 'owner' }); return call('PUT', at, { settings: { ...settings, websites }, revision }, { auth: 'owner' }); };
  await save({ show: true, pricePaise: 149900 });
  const [first] = (await call('GET', '/api/mis-catalogue/products?category=wedding-websites')).result;
  assert.equal(first.startingPrice, 1499);
  const guest = await newGuest(), mine = await draft(await db().collection('einvite_themes').findOne({ slug: 'rajwada' })), own = { guest, cookie: mine.cookie };
  await call('POST', '/api/shop/cart/items', { productUuid: first.productUuid, invitationId: mine.id, price: 1 }, { ...own, status: 201 });
  const order = await call('POST', '/api/shop/cart/confirm', { attemptId: 'website-attempt-0003', estimate: 1 }, { ...own, status: 201 });
  assert.deepEqual([order.estimate, order.journey], [1499, 'enquiry']);
  await save({ show: false, pricePaise: null });
  assert.equal((await call('GET', '/api/mis-catalogue/products?category=wedding-websites')).total, 0);
  assert.equal((await call('GET', '/api/mis-catalogue/categories')).result.some((c) => c.slug === 'wedding-websites'), false);
  await save({ show: true, pricePaise: null });
  const problems = (await call('GET', '/api/workspace/storefront/data-check', undefined, { auth: 'owner' })).checks.filter((c) => c.count);
  assert.deepEqual(problems.map((c) => c.key), ['product_names'], 'only what the MIS fixture itself repeats');
});
