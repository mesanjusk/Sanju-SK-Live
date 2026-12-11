import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { randomUUID } from 'node:crypto';
import { createPlatformRouter, clientAddress } from '../platform/router.js';
import { fakeDb, withPlatformIndexes } from './helpers/fakeDb.js';
import { PHOTO, weddingCard } from './helpers/designFixture.js';

// Test session: "Bearer <role>" authenticates as that role.
const verify = (req, res, next) => {
  const role = req.headers.authorization?.replace('Bearer ', '');
  if (!role) return res.status(401).json({ message: 'Authorization token is required' });
  req.user = { id: 'u-' + role, role, permissions: {} };
  next();
};

async function server({ limits } = {}) {
  const db = await withPlatformIndexes(fakeDb());
  const productUuid = randomUUID();
  const otherProductUuid = randomUUID();
  const listing = { _id: 'L1', productUuid, title: 'Royal card', price: 15, quantityPricing: [], published: true, active: true, productMaster: { kind: 'physical', variants: [] } };
  const otherListing = { ...listing, _id: 'L2', productUuid: otherProductUuid, title: 'Calendar' };
  const orders = [];
  let uploads = 0;
  const app = express();
  app.use(express.json());
  app.use('/api/platform', createPlatformRouter({
    verify,
    getDb: () => db,
    findProduct: async uuid => [listing, otherListing].find(l => l.productUuid === uuid) ?? null,
    // Test multipart stand-in: header x-test-photo carries the mime type.
    parsePhoto: async req => (req.headers['x-test-photo'] ? { buffer: Buffer.from('photo-bytes'), mimetype: req.headers['x-test-photo'], originalname: 'me.jpg' } : null),
    uploadCustomerPhoto: async () => {
      uploads += 1;
      return { public_id: 'sk-customer-uploads/p' + uploads, secure_url: 'https://res.cloudinary.com/demo/image/upload/v1/sk-customer-uploads/p' + uploads + '.jpg', asset_id: 'a' + uploads, version: 1, resource_type: 'image', type: 'upload', width: 1200, height: 900, bytes: 11, format: 'jpg' };
    },
    findByIdempotency: async key => orders.find(o => o.idempotencyKey === key) ?? null,
    insertOrder: async doc => { const saved = { _id: (orders.length + 1).toString(16).padStart(24, '0'), ...doc }; orders.push(saved); return saved; },
    limits,
  }));
  const listener = await new Promise(resolve => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = 'http://127.0.0.1:' + listener.address().port + '/api/platform';
  const call = async (method, path, { body, auth, guest, headers = {} } = {}) => {
    const response = await fetch(base + path, {
      method,
      headers: { 'content-type': 'application/json', ...(auth ? { authorization: 'Bearer ' + auth } : {}), ...(guest ? { 'x-sk-guest': guest } : {}), ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: response.status, body: await response.json().catch(() => null) };
  };
  return { call, db, productUuid, otherProductUuid, orders, uploads: () => uploads, close: () => new Promise(r => listener.close(r)) };
}

test('staff endpoints enforce granular permissions server-side', async t => {
  const s = await server();
  t.after(s.close);
  assert.equal((await s.call('GET', '/dashboard')).status, 401);
  assert.equal((await s.call('GET', '/dashboard', { auth: 'viewer' })).status, 200);
  assert.equal((await s.call('POST', '/designs', { auth: 'viewer', body: { document: weddingCard() } })).status, 403);
  assert.equal((await s.call('POST', '/designs', { auth: 'sales', body: { document: weddingCard() } })).status, 403);
  const created = await s.call('POST', '/designs', { auth: 'designer', body: { document: weddingCard() } });
  assert.equal(created.status, 201);
  assert.equal((await s.call('GET', '/permissions', { auth: 'designer' })).status, 403);
  assert.equal((await s.call('GET', '/permissions', { auth: 'admin' })).status, 200);
  assert.equal((await s.call('POST', '/print/plan', { auth: 'accounts', body: {} })).status, 403);
  const me = await s.call('GET', '/me', { auth: 'production' });
  assert.ok(me.body.permissions.includes('production.print'));
  assert.ok(!me.body.permissions.includes('products.delete'));
});

test('full customer journey: template → personalise → order, with isolation', async t => {
  const s = await server();
  t.after(s.close);
  // Designer creates and publishes the template for the product.
  const tpl = await s.call('POST', '/templates', { auth: 'designer', body: { productUuid: s.productUuid, title: 'Royal', document: weddingCard() } });
  assert.equal(tpl.status, 201);
  const pub = await s.call('POST', '/templates/' + tpl.body.templateUuid + '/publish', { auth: 'designer', body: { revisionUuid: tpl.body.design.revisionUuid } });
  assert.equal(pub.status, 200);

  const info = await s.call('GET', '/products/' + s.productUuid + '/personalization');
  assert.equal(info.body.available, true);
  assert.equal(info.body.fields[0].layerId, 'names');

  const { body: { token } } = await s.call('POST', '/guest-session');
  const { body: { token: other } } = await s.call('POST', '/guest-session');
  const draft = await s.call('POST', '/products/' + s.productUuid + '/designs', { guest: token });
  assert.equal(draft.status, 201);
  assert.equal((await s.call('GET', '/designs/' + draft.body.designUuid, { guest: other })).status, 403);
  assert.equal((await s.call('GET', '/designs/' + draft.body.designUuid)).status, 403);

  const edit = await s.call('PATCH', '/designs/' + draft.body.designUuid + '/customer', { guest: token, body: { expectedRevision: 1, edits: { names: { text: 'Asha & Ravi' } } } });
  assert.equal(edit.status, 200);
  const forbidden = await s.call('PATCH', '/designs/' + draft.body.designUuid + '/customer', { guest: token, body: { expectedRevision: 2, edits: { border: { fill: '#ff0000' } } } });
  assert.equal(forbidden.status, 422);
  const stale = await s.call('PATCH', '/designs/' + draft.body.designUuid + '/customer', { guest: token, body: { expectedRevision: 1, edits: { names: { text: 'x' } } } });
  assert.equal(stale.status, 409);

  const order = await s.call('POST', '/orders', { guest: token, body: { attemptId: 'web-attempt-000001', productUuid: s.productUuid, designUuid: draft.body.designUuid, quantity: 50, customer: { name: 'Asha', phone: '9876543210' } } });
  assert.equal(order.status, 201);
  assert.match(order.body.orderNumber, /^SK-\d{6}-/);
  assert.equal(order.body.amountPaise, 75000);
  assert.match(order.body.whatsappText, new RegExp(order.body.orderNumber));
  assert.equal(s.orders[0].designRevisionUuid, edit.body.revisionUuid);
  const replay = await s.call('POST', '/orders', { guest: token, body: { attemptId: 'web-attempt-000001', productUuid: s.productUuid, designUuid: draft.body.designUuid, quantity: 50, customer: { name: 'Asha', phone: '9876543210' } } });
  assert.equal(replay.status, 200);
  assert.equal(replay.body.trackingToken, undefined); // only issued once
  assert.equal(s.orders.length, 1);

  // Staff reviewing the order can open the snapshot design.
  assert.equal((await s.call('GET', '/designs/' + draft.body.designUuid, { auth: 'production' })).status, 200);
});

test('validation errors are 422 and unknown products 404', async t => {
  const s = await server();
  t.after(s.close);
  const bad = await s.call('POST', '/designs', { auth: 'designer', body: { document: { unit: 'px', width: 1, height: 1, pages: [] } } });
  assert.equal(bad.status, 422);
  assert.equal((await s.call('GET', '/products/' + randomUUID() + '/personalization')).status, 404);
  const plan = await s.call('POST', '/print/plan', { auth: 'production', body: { sheet: { preset: 'SRA3' }, item: { w: 90, h: 54, bleed: 2 }, quantity: 100, duplex: true, numbering: { start: 1, pad: 3 } } });
  assert.equal(plan.status, 200);
  assert.equal(plan.body.back.length, plan.body.placements.length);
  assert.equal(plan.body.numbers[0], '001');
  const check = await s.call('POST', '/print/check', { auth: 'designer', body: { width: 5, height: 7, unit: 'in', dpi: 300, sourcePx: 1000, sourcePy: 1400 } });
  assert.equal(check.body.resolution.status, 'warning');
});

test('studio support endpoints: list, rename, template lookup and public asset resolution', async t => {
  const s = await server();
  t.after(s.close);
  const tpl = await s.call('POST', '/templates', { auth: 'designer', body: { productUuid: s.productUuid, title: 'Royal', document: weddingCard() } });
  const own = await s.call('POST', '/designs', { auth: 'designer', body: { title: 'Poster', document: weddingCard() } });
  const list = await s.call('GET', '/designs', { auth: 'designer' });
  assert.equal(list.status, 200);
  assert.equal(list.body.items.length, 2);
  assert.ok(list.body.items.every(i => i.document === undefined));
  assert.equal((await s.call('GET', '/designs?kind=template', { auth: 'designer' })).body.items.length, 1);
  assert.equal((await s.call('GET', '/designs', { auth: 'sales' })).status, 403);

  const renamed = await s.call('PATCH', '/designs/' + own.body.designUuid, { auth: 'designer', body: { title: '  New name  ' } });
  assert.equal(renamed.body.title, 'New name');
  assert.equal((await s.call('PATCH', '/designs/' + own.body.designUuid, { auth: 'designer', body: { title: ' ' } })).status, 409);

  const lookup = await s.call('GET', '/designs/' + tpl.body.design.designUuid + '/template', { auth: 'designer' });
  assert.equal(lookup.body.template.templateUuid, tpl.body.templateUuid);
  assert.equal((await s.call('GET', '/designs/' + own.body.designUuid + '/template', { auth: 'designer' })).body.template, null);
  assert.equal((await s.call('GET', '/templates?productUuid=' + s.productUuid, { auth: 'designer' })).body.templates.length, 1);

  const pub = randomUUID(), priv = randomUUID();
  await s.db.collection('assets').insertOne({ assetUuid: pub, originalUrl: 'https://res.cloudinary.com/demo/image/upload/a.png', width: 10, height: 10, visibility: 'public', status: 'active' });
  await s.db.collection('assets').insertOne({ assetUuid: priv, originalUrl: 'https://private.example/b.png', visibility: 'private', status: 'active' });
  const assets = await s.call('GET', '/assets?uuids=' + pub + ',' + priv);
  assert.deepEqual(assets.body.assets.map(a => a.assetUuid), [pub]);
  assert.equal((await s.call('GET', '/assets?uuids=not-a-uuid')).status, 422);
});

test('public endpoints are rate limited per client', async t => {
  const s = await server({ limits: { guest: 2 } });
  t.after(s.close);
  assert.equal((await s.call('POST', '/guest-session')).status, 201);
  assert.equal((await s.call('POST', '/guest-session')).status, 201);
  assert.equal((await s.call('POST', '/guest-session')).status, 429);
});

test('client address uses the proxy-appended entry, not a spoofable first entry', () => {
  assert.equal(clientAddress({ headers: { 'x-forwarded-for': '1.1.1.1, 203.0.113.9' }, socket: {} }), '203.0.113.9');
  assert.equal(clientAddress({ headers: {}, socket: { remoteAddress: '10.0.0.1' } }), '10.0.0.1');
});

test('customer photos are private to the session and usable only in its own design', async t => {
  const s = await server();
  t.after(s.close);
  const card = weddingCard();
  card.pages[0].layers.push({ id: 'photo', type: 'image', assetUuid: PHOTO, x: 1, y: 4, w: 3, h: 2, customer: { editable: true, fields: ['image'], label: 'Your photo' } });
  await s.db.collection('assets').insertOne({ _id: 'pub', assetUuid: PHOTO, originalUrl: 'https://res.cloudinary.com/demo/image/upload/v1/frame.png', visibility: 'public', status: 'active', resourceType: 'image', width: 800, height: 800 });
  const tpl = await s.call('POST', '/templates', { auth: 'designer', body: { productUuid: s.productUuid, title: 'Photo card', document: card } });
  await s.call('POST', '/templates/' + tpl.body.templateUuid + '/publish', { auth: 'designer', body: { revisionUuid: tpl.body.design.revisionUuid } });
  const { body: { token } } = await s.call('POST', '/guest-session');
  const { body: { token: other } } = await s.call('POST', '/guest-session');
  const mine = (await s.call('POST', '/products/' + s.productUuid + '/designs', { guest: token })).body;
  const theirs = (await s.call('POST', '/products/' + s.productUuid + '/designs', { guest: other })).body;
  assert.equal(mine.locked, false);

  // Upload: only to your own design, only images.
  assert.equal((await s.call('POST', '/designs/' + mine.designUuid + '/photos', { guest: token })).status, 400);
  assert.equal((await s.call('POST', '/designs/' + mine.designUuid + '/photos', { guest: token, headers: { 'x-test-photo': 'image/gif' } })).status, 409);
  assert.equal((await s.call('POST', '/designs/' + mine.designUuid + '/photos', { guest: other, headers: { 'x-test-photo': 'image/jpeg' } })).status, 403);
  assert.equal(s.uploads(), 0, 'nothing reaches the provider before checks pass');
  const photo = await s.call('POST', '/designs/' + mine.designUuid + '/photos', { guest: token, headers: { 'x-test-photo': 'image/jpeg' } });
  assert.equal(photo.status, 201);
  assert.match(photo.body.url, /sk-customer-uploads/);
  const stored = await s.db.collection('assets').findOne({ assetUuid: photo.body.assetUuid });
  assert.equal(stored.visibility, 'private');
  assert.ok(stored.ownerId && stored.ownerId !== token, 'owned by the hashed session key, never the raw token');

  // Private photos never resolve through the public lookup.
  assert.equal((await s.call('GET', '/assets?uuids=' + photo.body.assetUuid)).body.assets.length, 0);
  // Another session cannot place my photo in its design.
  const steal = await s.call('PATCH', '/designs/' + theirs.designUuid + '/customer', { guest: other, body: { expectedRevision: 1, edits: { photo: { image: photo.body.assetUuid } } } });
  assert.equal(steal.status, 422);
  const used = await s.call('PATCH', '/designs/' + mine.designUuid + '/customer', { guest: token, body: { expectedRevision: 1, edits: { photo: { image: photo.body.assetUuid } } } });
  assert.equal(used.status, 200);

  // Design assets: owner and staff see the photo; another session is refused.
  const ownerView = await s.call('GET', '/designs/' + mine.designUuid + '/assets', { guest: token });
  assert.deepEqual(ownerView.body.assets.map(a => a.assetUuid).sort(), [PHOTO, photo.body.assetUuid].sort());
  assert.equal((await s.call('GET', '/designs/' + mine.designUuid + '/assets', { guest: other })).status, 403);
  assert.equal((await s.call('GET', '/designs/' + mine.designUuid + '/assets')).status, 403);
  assert.equal((await s.call('GET', '/designs/' + mine.designUuid + '/assets', { auth: 'production' })).body.assets.length, 2);
  assert.equal((await s.call('GET', '/designs/' + mine.designUuid + '/assets', { auth: 'accounts' })).status, 403);
  // Their design does not expose my photo even to staff.
  assert.equal((await s.call('GET', '/designs/' + theirs.designUuid + '/assets', { auth: 'production' })).body.assets.length, 1);

  // Orders: the design must be for the ordered product; tracking ref is returned once.
  const wrong = await s.call('POST', '/orders', { guest: token, body: { attemptId: 'web-attempt-photo-01', productUuid: s.otherProductUuid, designUuid: mine.designUuid, quantity: 1, customer: { name: 'Asha', phone: '9876543210' } } });
  assert.equal(wrong.status, 409);
  const order = await s.call('POST', '/orders', { guest: token, body: { attemptId: 'web-attempt-photo-02', productUuid: s.productUuid, designUuid: mine.designUuid, quantity: 1, customer: { name: 'Asha', phone: '9876543210' } } });
  assert.equal(order.status, 201);
  assert.match(order.body.trackingToken, /^[a-f0-9]{64}$/);
  assert.match(order.body.trackingRef, /^[a-f0-9]{24}$/);
  // Locked after ordering: no more photos or edits.
  assert.equal((await s.call('GET', '/designs/' + mine.designUuid, { guest: token })).body.locked, true);
  assert.equal((await s.call('POST', '/designs/' + mine.designUuid + '/photos', { guest: token, headers: { 'x-test-photo': 'image/jpeg' } })).status, 409);
});

test('staff choose per template whether customers order online or on WhatsApp', async t => {
  const s = await server();
  t.after(s.close);
  const tpl = await s.call('POST', '/templates', { auth: 'designer', body: { productUuid: s.productUuid, title: 'Royal', document: weddingCard() } });
  await s.call('POST', '/templates/' + tpl.body.templateUuid + '/publish', { auth: 'designer', body: { revisionUuid: tpl.body.design.revisionUuid } });
  assert.equal((await s.call('GET', '/products/' + s.productUuid + '/personalization')).body.orderMode, 'online');

  const path = '/templates/' + tpl.body.templateUuid;
  assert.equal((await s.call('PATCH', path, { body: { orderMode: 'whatsapp' } })).status, 401);
  assert.equal((await s.call('PATCH', path, { auth: 'accounts', body: { orderMode: 'whatsapp' } })).status, 403);
  assert.equal((await s.call('PATCH', path, { auth: 'designer', body: { orderMode: 'cash' } })).status, 422);
  const ok = await s.call('PATCH', path, { auth: 'designer', body: { orderMode: 'whatsapp' } });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.orderMode, 'whatsapp');
  assert.equal((await s.call('GET', '/products/' + s.productUuid + '/personalization')).body.orderMode, 'whatsapp');
  assert.equal((await s.call('GET', '/designs/' + tpl.body.design.designUuid + '/template', { auth: 'designer' })).body.template.orderMode, 'whatsapp');
});
