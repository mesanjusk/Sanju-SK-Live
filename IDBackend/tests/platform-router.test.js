import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { randomUUID } from 'node:crypto';
import { createPlatformRouter, clientAddress } from '../platform/router.js';
import { fakeDb, withPlatformIndexes } from './helpers/fakeDb.js';
import { weddingCard } from './helpers/designFixture.js';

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
  const listing = { _id: 'L1', productUuid, title: 'Royal card', price: 15, quantityPricing: [], published: true, active: true, productMaster: { kind: 'physical', variants: [] } };
  const orders = [];
  const app = express();
  app.use(express.json());
  app.use('/api/platform', createPlatformRouter({
    verify,
    getDb: () => db,
    findProduct: async uuid => (uuid === productUuid ? listing : null),
    findByIdempotency: async key => orders.find(o => o.idempotencyKey === key) ?? null,
    insertOrder: async doc => { orders.push(doc); return doc; },
    limits,
  }));
  const listener = await new Promise(resolve => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = 'http://127.0.0.1:' + listener.address().port + '/api/platform';
  const call = async (method, path, { body, auth, guest } = {}) => {
    const response = await fetch(base + path, {
      method,
      headers: { 'content-type': 'application/json', ...(auth ? { authorization: 'Bearer ' + auth } : {}), ...(guest ? { 'x-sk-guest': guest } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: response.status, body: await response.json().catch(() => null) };
  };
  return { call, db, productUuid, orders, close: () => new Promise(r => listener.close(r)) };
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
