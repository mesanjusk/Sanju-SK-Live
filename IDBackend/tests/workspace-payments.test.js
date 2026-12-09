import test from 'node:test';
import assert from 'node:assert/strict';
import { canViewWorkspacePayments, parseWorkspacePaymentQuery, workspacePaymentFields, workspacePaymentPage, workspacePaymentsLimit } from '../utils/workspacePayments.js';
import { visibleNavigation } from '../../IDFrontend/src/components/admin/workspaceNavigation.mjs';

const id = 'a'.repeat(24);
const row = options => ({
  _id: id, currency: 'INR', status: 'pending_quote', workflowStatus: 'new_order',
  createdAt: new Date('2026-12-09T04:12:00Z'), ...options,
});
const result = options => workspacePaymentPage([row(options)]).entries[0];

test('finance visibility does not grant this read-only view to staff or other roles', () => {
  const tab = { key: 'payments', permission: 'canManageOrders' };
  for (const role of ['staff','sales','viewer','customer']) {
    const user = { role, permissions: { canManageOrders: true, canManageProducts: true } };
    assert.equal(canViewWorkspacePayments(user), false);
    assert.deepEqual(visibleNavigation([tab], user), []);
  }
  assert.equal(canViewWorkspacePayments({ role: 'admin' }), true);
  const manager = { role: 'manager', permissions: { canManageOrders: true } };
  assert.equal(canViewWorkspacePayments(manager), true);
  assert.deepEqual(visibleNavigation([tab], manager), [tab]);
  assert.equal(canViewWorkspacePayments({ ...manager, permissions: { canManageOrders: false } }), false);
});

test('only an exact order ID or an older-page cursor is accepted', () => {
  assert.deepEqual(parseWorkspacePaymentQuery({ before: id.toUpperCase() }), { before: id, order: undefined });
  assert.deepEqual(parseWorkspacePaymentQuery({ order: id }), { before: undefined, order: id });
  for (const query of [{ order:'x' }, { before:{ $ne:null } }, { order:[id,id] }, { order:id,before:id }, { limit:999 }, { phone:'9876543210' }])
    assert.equal(parseWorkspacePaymentQuery(query), null);
});

test('unconfirmed estimates are hidden; offline funds are separate and balance applies only to active quotes', () => {
  assert.equal(result({ amountPaise: 19900 }).quotePaise, null);
  assert.equal(result({ amountPaise: 19900 }).estimatedBalancePaise, null);
  const offline = result({ status: 'quoted', quotedAmountPaise: 15000, offlineCollectedPaise: 5000 });
  assert.equal(offline.state, 'offline_recorded');
  assert.equal(offline.estimatedBalancePaise, 10000);
  assert.equal(offline.gatewayCapturedPaise, null);
  const excess = result({ status: 'quoted', quotedAmountPaise: 500, offlineCollectedPaise: 900 });
  assert.equal(excess.estimatedBalancePaise, null);
  assert.equal(excess.offlineExceedsQuote, true);
  const cancelled = result({ status: 'quoted', quotedAmountPaise: 7000, workflowStatus: 'cancelled' });
  assert.equal(cancelled.estimatedBalancePaise, null);
  assert.equal(cancelled.productionCancelled, true);
  assert.equal(result({ status: 'pending_payment', amountPaise: 18000 }).pendingGatewayPaise, 18000);
});

test('only supported capture evidence and consistent refunds are presented as verified', () => {
  const gateway = { captureEvidence: true, status: 'paid', amountPaise: 6000, offlineCollectedPaise: 2000, quotedAmountPaise: 7000 };
  const captured = result(gateway);
  assert.equal(captured.state, 'gateway_captured');
  assert.equal(captured.gatewayCapturedPaise, 6000);
  assert.equal(captured.offlineRecordedPaise, 2000);
  assert.equal(captured.estimatedBalancePaise, null);
  assert.equal(result({ ...gateway, refundedPaise: 2000 }).state, 'gateway_partially_refunded');
  assert.equal(result({ ...gateway, status: 'refunded', refundedPaise: 6000 }).state, 'gateway_refunded');
  for (const options of [{ ...gateway, captureEvidence: false }, { ...gateway, refundedPaise: 6500 },
    { ...gateway, status: 'refunded', refundedPaise: 2000 }, { ...gateway, currency: 'USD' },
    { ...gateway, offlineCollectedPaise: -10 }, { ...gateway, status: 'bogus' }]) {
    assert.equal(result(options).state, 'needs_review');
    assert.equal(result(options).gatewayCapturedPaise, null);
  }
});

test('a fixed page returns only the safe payment DTO without customer and provider references', () => {
  const secret = 'FIXTURE_PERSONAL_DATA';
  const rows = Array.from({ length: workspacePaymentsLimit }, (_, index) =>
    row({ _id: String(index).padStart(24, '0'), customer: { name: secret, phone: secret },
      gatewayPaymentId: secret, offlinePaymentReference: secret, captureEvidence: true,
      trackingTokenHash: secret, status: 'paid', amountPaise: 100 }));
  const page = workspacePaymentPage(rows);
  assert.equal(page.entries.length, 25);
  assert.equal(page.nextBefore, page.entries.at(-1).id);
  assert(!JSON.stringify(page).includes(secret));
  assert(!Object.hasOwn(page.entries[0], 'captureEvidence'));
  assert(!Object.keys(workspacePaymentFields).some(key => /customer|gateway.*id|token|reference|notes/i.test(key) && key !== '_id'));
});
