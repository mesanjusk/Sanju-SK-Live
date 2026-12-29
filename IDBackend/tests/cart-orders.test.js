import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { createCartOrdersRouter } from '../routes/cartOrders.js';
import { searchFilter } from '../platform/cartOrders.js';
import { permissionsFor } from '../utils/userAccounts.js';

const ORDER = {
  _id: 'a'.repeat(24), orderUuid: '11111111-1111-4111-8111-111111111111', orderNumber: 'SK-261225-ABCDE', idempotencyKey: 'browser-secret:attempt', guestKey: 'browser-secret',
  customerUuid: 'c1', customer: { name: 'Asha', mobile: '9876543210' }, createdAt: new Date(), status: 'confirmed', estimate: 500, needsQuote: true, notes: 'Urgent',
  lines: [{ cartItemUuid: 'l1', productUuid: 'p1', title: 'Card', options: { qty: 100 }, print: { fields: { mainText: 'Hi' }, layout: [], pages: [{ img: 0, bg: '' }] }, estimate: 500, priceOnRequest: false }],
};
// One order; enough of the driver for these rules. Queries run against real MongoDB in tests/database.
function fakeDb(databaseName = 'sanjusk') {
  const names = [], order = structuredClone(ORDER);
  const cursor = (rows) => ({ sort: () => cursor(rows), limit: () => cursor(rows), toArray: async () => structuredClone(rows) });
  return { databaseName, names, order, collection: (name) => {
    names.push(name);
    return {
      find: () => cursor([order]), aggregate: () => cursor([{ _id: null, count: 1 }]),
      findOne: async (f) => (f.orderUuid === order.orderUuid ? structuredClone(order) : null),
      updateOne: async (f, u) => {
        const current = order.stage ?? null;
        if (!(f.stage?.$in ?? [f.stage]).includes(current)) return { matchedCount: 0 };
        Object.assign(order, u.$set); (order.stageHistory ??= []).push(...u.$push.stageHistory.$each);
        return { matchedCount: 1 };
      },
    };
  } };
}
async function start(t, db, role, env = {}) {
  const app = express(); app.use(express.json());
  app.use('/o', createCartOrdersRouter({ env, getDb: () => db, newId: (id) => id,
    verify: (req, res, next) => { if (!role) return res.status(401).json({}); req.user = { role, username: 'Team ' + role, permissions: permissionsFor(role) }; return next(); },
    catalog: async () => ({ byUuid: new Map([['p1', { kind: 'item', images: ['today.jpg'] }]]) }) }));
  const s = app.listen(0); await new Promise((r) => s.once('listening', r)); t.after(() => s.close());
  return async (method, path, body) => {
    const res = await fetch(`http://127.0.0.1:${s.address().port}/o${path}`, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
    return { status: res.status, body: await res.json(), cache: res.headers.get('cache-control') };
  };
}
const ONE = '/' + ORDER.orderUuid;

test('only accounts with order access can read or change cart orders', async (t) => {
  for (const [role, status] of [[null, 401], ['viewer', 403], ['sales', 403], ['designer', 403], ['accounts', 403]]) {
    const call = await start(t, fakeDb(), role);
    for (const [method, path, body] of [['POST', '/list', {}], ['GET', ONE], ['PATCH', ONE, { from: 'new', stage: 'designing' }]]) {
      assert.equal((await call(method, path, body)).status, status, `${role} ${method}`);
    }
  }
});

test('browser keys never leave the server and production staff see no prices', async (t) => {
  for (const [role, finance] of [['admin', true], ['manager', true], ['staff', false], ['production', false]]) {
    const call = await start(t, fakeDb(), role);
    const list = await call('POST', '/list', {}), one = await call('GET', ONE);
    assert.equal(list.body.orders.length, 1);
    assert.equal(list.body.counts.new, 1);
    assert.match(one.cache, /no-store/);
    const text = JSON.stringify([list.body, one.body]);
    assert.doesNotMatch(text, /browser-secret|idempotencyKey|guestKey/);
    assert.equal(/estimate|needsQuote|priceOnRequest/.test(text), finance, role);
    assert.equal(one.body.canCancel, finance);
    assert.deepEqual(one.body.lines[0].images, ['today.jpg']); // placed before photos were kept on the line
  }
});

test('stage changes are recorded, need the stage on screen, and leave the cart status alone', async (t) => {
  const db = fakeDb(), staff = await start(t, db, 'staff'), admin = await start(t, db, 'admin');
  const moved = await staff('PATCH', ONE, { from: 'new', stage: 'designing', note: 'Started\u0007' });
  assert.equal(moved.body.stage, 'designing');
  assert.deepEqual([moved.body.history[0].note, moved.body.history[0].by], ['Started', 'Team staff']);
  assert.equal((await staff('PATCH', ONE, { from: 'new', stage: 'printing' })).status, 409);
  assert.equal((await staff('PATCH', ONE, { from: 'designing', stage: 'designing' })).status, 422);
  assert.equal((await staff('PATCH', ONE, { from: 'designing', stage: 'cancelled' })).status, 422);
  assert.equal((await staff('PATCH', ONE, { from: 'designing', stage: 'lost' })).status, 422);
  assert.equal((await admin('PATCH', ONE, { from: 'designing', stage: 'cancelled' })).status, 200);
  assert.equal((await staff('PATCH', ONE, { from: 'cancelled', stage: 'new' })).status, 422);
  assert.equal(db.order.status, 'confirmed');
  assert.equal((await staff('GET', '/not-an-id')).status, 404);
});

test('once the order is in MIS its progress is changed there only; notes still work here', async (t) => {
  const db = fakeDb(); db.order.mis = { orderNumber: 1203, orderUuid: 'm', stage: 'new_design', amount: 640 };
  const staff = await start(t, db, 'staff'), admin = await start(t, db, 'admin');
  const refused = await staff('PATCH', ONE, { from: 'new', stage: 'designing' });
  assert.deepEqual([refused.status, /MIS order 1203/.test(refused.body.message)], [422, true]);
  assert.equal((await staff('PATCH', ONE, { from: 'new', stage: 'new', note: 'Called' })).status, 200);
  assert.match((await admin('POST', ONE + '/journey', { action: 'payment', paise: 1000 })).body.message, /MIS order 1203/);
  const [seen, own] = [(await staff('GET', ONE)).body, (await admin('GET', ONE)).body];
  assert.deepEqual([seen.misOrder, seen.misAmount, own.misAmount], [1203, undefined, 640], 'amounts stay with managers');
});

test('search understands order numbers, mobiles and names, and never runs as a pattern', () => {
  assert.deepEqual(searchFilter('  '), {});
  assert.deepEqual(searchFilter({ $gt: '' }), {});
  assert.equal(searchFilter('sk-2612').orderNumber.$regex, '^SK-2612');
  assert.equal(searchFilter('+91 98765 43210')['customer.mobile'].$regex, '9876543210');
  assert.equal(searchFilter('a.*(b')['customer.name'].$regex, 'a\\.\\*\\(b');
});

test('refuses the MIS database unless website collections are prefixed', async (t) => {
  const db = fakeDb('mis');
  assert.equal((await (await start(t, db, 'admin'))('POST', '/list', {})).status, 503);
  assert.equal((await (await start(t, db, 'admin', { SK_COLLECTION_PREFIX: 'web_' }))('POST', '/list', {})).status, 200);
  assert.deepEqual([...new Set(db.names)], ['web_cart_orders']);
});
