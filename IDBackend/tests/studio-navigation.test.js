import test from 'node:test';
import assert from 'node:assert/strict';
import { visibleNavigation, roleLabels } from '../../IDFrontend/src/components/admin/workspaceNavigation.mjs';
import { can } from '../platform/permissions.js';

const items = [
  { key: 'design-studio', permission: 'canManageProducts' },
  { key: 'media-library', permission: 'canManageProducts' },
  { key: 'listings', permission: 'canManageProducts' },
  { key: 'orders', permission: 'canManageOrders' },
];
const keys = session => visibleNavigation(items, session).map(i => i.key);

test('SK Design Studio is visible exactly where the server allows designs.edit', () => {
  for (const role of ['designer', 'production', 'accounts']) assert.ok(roleLabels[role], role + ' has a label');
  const designer = { role: 'designer', permissions: { canViewDashboard: true } };
  assert.deepEqual(keys(designer), ['design-studio', 'media-library']);
  assert.ok(can(designer, 'designs.edit') && can(designer, 'media.manage'));
  const manager = { role: 'manager', permissions: { canManageProducts: true } };
  assert.deepEqual(keys(manager), ['design-studio', 'media-library', 'listings']);
  assert.ok(can(manager, 'designs.edit'));
  const sales = { role: 'sales', permissions: { canManageOrders: true } };
  assert.deepEqual(keys(sales), ['orders']);
  assert.ok(!can(sales, 'designs.edit') && !can(sales, 'media.manage'));
  const production = { role: 'production', permissions: { canManageOrders: true } };
  assert.deepEqual(keys(production), ['orders']);
  assert.ok(!can(production, 'designs.edit'));
  assert.equal(keys({ role: 'admin' }).length, items.length);
});
