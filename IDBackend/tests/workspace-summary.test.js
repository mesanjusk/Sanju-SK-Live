import assert from 'node:assert/strict';
import test from 'node:test';
import { shouldRefreshWorkspace } from '../../IDFrontend/src/components/admin/workspaceSummaryRefresh.mjs';
import { permissionsFor } from '../utils/userAccounts.js';
import { businessDay, createWorkspaceSummary, summaryKeys } from '../utils/workspaceSummary.js';

function account(role, overrides) {
  return { role, permissions: permissionsFor(role, overrides) };
}

test('authorization gates both the summary and the exact counters fetched', async () => {
  const invoked = [];
  const summary = createWorkspaceSummary({
    products: () => invoked.push('products'),
    leads: () => invoked.push('leads'),
    leadsToday: () => invoked.push('leadsToday'),
    newLeads: () => invoked.push('newLeads'),
  });
  assert.equal(await summary(null), null);
  assert.equal(await summary({ role: 'customer', permissions: { canViewDashboard: true, canManageLeads: true } }), null);
  assert.equal(await summary(account('manager', { canViewDashboard: false })), null);
  assert.deepEqual((await summary(account('staff'))).metrics, {});
  assert.deepEqual((await summary(account('viewer'))).metrics, {});
  assert.deepEqual(invoked, []);
  assert.deepEqual(Object.keys((await summary(account('sales'))).metrics), ['leads', 'leadsToday', 'newLeads']);
  assert.deepEqual(invoked, ['leads', 'leadsToday', 'newLeads']);
  assert.deepEqual(summaryKeys(account('staff', { canManageProducts: true })), ['products']);
  assert.deepEqual(summaryKeys(account('admin')), ['products','categories','subcategories','banners','leads','leadsToday','newLeads']);
});

test('refresh shares queries while running and within the short cache, without granting additional counters', async () => {
  let now = 2_000_000, hits = 0;
  let release;
  const wait = new Promise(resolve => { release = resolve; });
  const summary = createWorkspaceSummary({
    products: async () => { ++hits; await wait; return 360; },
  }, { now: () => now });
  const catalogueStaff = account('staff', { canManageProducts: true });
  const first = summary(catalogueStaff), second = summary(catalogueStaff);
  release();
  assert.deepEqual(await first, await second);
  assert.equal(hits, 1);
  assert.deepEqual(await summary(account('staff')), { metrics: {}, unavailable: [], asOf: new Date(now).toISOString() });
  now += 11_000;
  assert.equal((await summary(catalogueStaff)).asOf, new Date(now - 11_000).toISOString());
  assert.equal(hits, 1);
  now += 20_000;
  assert.equal((await summary(catalogueStaff)).metrics.products, 360);
  assert.equal(hits, 2);
});

test('IST day rolls at 18:30 UTC regardless of server settings; partial failures do not zero out counts', async () => {
  let now = Date.parse('2026-12-09T18:29:58Z');
  const days = [];
  const summary = createWorkspaceSummary({
    leadsToday: filter => { days.push(filter.createdAt); return days.length; },
    leads: () => 0,
    newLeads: filter => { assert.deepEqual(filter, { status: 'new' }); throw Error('database address'); },
  }, { now: () => now });
  assert.deepEqual(businessDay(now), {
    $gte: new Date('2026-12-08T18:30:00Z'), $lt: new Date('2026-12-09T18:30:00Z'),
  });
  const before = await summary(account('sales'));
  assert.deepEqual(before.metrics, { leads: 0, leadsToday: 1 });
  assert.deepEqual(before.unavailable, ['newLeads']);
  assert(!JSON.stringify(before).includes('database address'));
  now = Date.parse('2026-12-09T18:30:01Z');
  assert.equal((await summary(account('sales'))).metrics.leadsToday, 2);
  assert.equal(days.length, 2);
});


test('auto refresh is limited to visible focused windows, manual refresh skips cadence, and requests never overlap', () => {
  const base = { time: 60_000, lastAttempt: 0, visibility: 'visible', focused: true };
  assert.equal(shouldRefreshWorkspace(base), true);
  assert.equal(shouldRefreshWorkspace({ ...base, time: 59_999 }), false);
  assert.equal(shouldRefreshWorkspace({ ...base, visibility: 'hidden' }), false);
  assert.equal(shouldRefreshWorkspace({ ...base, focused: false }), false);
  assert.equal(shouldRefreshWorkspace({ ...base, time: 100, manual: true }), true);
  assert.equal(shouldRefreshWorkspace({ ...base, manual: true, inProgress: true }), false);
});

test('a database failure shares a brief retry backoff without masquerading as zero', async () => {
  let calls = 0, now = 5_000;
  const summary = createWorkspaceSummary({ products: () => { ++calls; throw Error('database unavailable'); } }, { now: () => now });
  const user = account('staff', { canManageProducts: true });
  assert.deepEqual((await summary(user)).unavailable, ['products']);
  assert.deepEqual((await summary(user)).metrics, {});
  assert.equal(calls, 1);
  now += 5000;
  await summary(user);
  assert.equal(calls, 2);
});
