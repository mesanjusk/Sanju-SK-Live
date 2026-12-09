import test from 'node:test';
import assert from 'node:assert/strict';
import { canLookupCustomerOrders, lookUpCustomerOrderInput, customerOrderPage, customerHistoryLimit, createCustomerLookupLimit } from '../utils/customerOrderLookup.js';
import { visibleNavigation } from '../../IDFrontend/src/components/admin/workspaceNavigation.mjs';

const ownerId = 'a'.repeat(24);
const entryId = n => n.toString(16).padStart(24, '0');
const customerTab = { key: 'customers', permission: 'canManageOrders' };

test('only active explicit Admin or Manager with order permission may look up customer orders', () => {
  for (const role of ['staff','sales','viewer','customer']) {
    const user = { role, permissions: { canManageOrders: true } };
    assert.equal(canLookupCustomerOrders(user), false);
    assert.deepEqual(visibleNavigation([customerTab], user), []);
  }
  const manager = { role: 'manager', permissions: { canManageOrders: true } };
  assert.equal(canLookupCustomerOrders(manager), true);
  assert.deepEqual(visibleNavigation([customerTab], manager), [customerTab]);
  assert.equal(canLookupCustomerOrders({ ...manager, permissions: { canManageOrders: false } }), false);
  assert.equal(canLookupCustomerOrders({ ...manager, isActive: false }), false);
  assert.equal(canLookupCustomerOrders({ role: 'admin' }), true);
  assert.equal(canLookupCustomerOrders({ role: 'admin', isActive: false }), false);
  assert.equal(canLookupCustomerOrders({}), false);
});

test('only an exact Indian mobile and ObjectId cursor become lookup inputs; reject other keys/operators', () => {
  for (const mobile of ['9876543210','+919876543210','+91 98765 43210','9198765-43210']) {
    assert.deepEqual(lookUpCustomerOrderInput({ mobile, before: ownerId.toUpperCase() }), { phone: '9876543210', before: ownerId });
  }
  for (const input of [null, [], { mobile: '98765' }, { mobile: '/987.*/' }, { mobile: '9876543210x' },
    { mobile: 9876543210 }, { mobile: { $ne: null } }, { mobile: '9876543210', before: { $lt: 1 } },
    { mobile: '9876543210', before: 'not-a-cursor' }, { mobile: '9876543210', limit: 500 }]) {
    assert.equal(lookUpCustomerOrderInput(input), null);
  }
});

test('response is page-limited and excludes all other order and contact fields', () => {
  const bust = String('PRIVATE CONTACT TEST');
  const rows = Array.from({ length: customerHistoryLimit }, (_, i) => ({
    _id: entryId(100-i), title: bust, customer: { name: 'Synthetic Test', phone: bust, address: bust, instructions: bust },
    createdAt: new Date('2026-12-09T03:42:00Z'), gatewayOrderId: bust, trackingTokenHash: bust,
    workflowStatus: i === 0 ? 'delivered' : 'unknown', quotedAmountPaise: 900,
  }));
  const page = customerOrderPage(rows);
  assert.equal(page.entries.length, 20);
  assert.equal(page.nextBefore, page.entries.at(-1).id);
  assert.deepEqual(page.entries[0], {
    id: entryId(100), nameAtOrder: 'Synthetic Test', placedAt: '2026-12-09T03:42:00.000Z', stage: 'delivered',
  });
  assert.equal(page.entries[1].stage, null);
  assert(!JSON.stringify(page).includes(bust));
  assert.equal(customerOrderPage(rows.slice(0,20)).nextBefore, null);
});

test('lookup limiter is actor and process bounded and rotates storage on the window', () => {
  let time = 1000;
  const allowed = createCustomerLookupLimit({ now: () => time, actorLimit: 2, globalLimit: 3, durationMs: 500 });
  assert.equal(allowed('ip-test'), false);
  assert.equal(allowed(ownerId), true);
  assert.equal(allowed(ownerId.toUpperCase()), true);
  assert.equal(allowed(ownerId), false);
  assert.equal(allowed(entryId(22)), true);
  assert.equal(allowed(entryId(33)), false);
  time += 500;
  assert.equal(allowed(ownerId), true);
});
