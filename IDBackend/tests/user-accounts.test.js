import assert from 'node:assert/strict';
import test from 'node:test';
import { canAccessAccounts, parseAccount, ROLE_DEFAULTS } from '../utils/userAccounts.js';

const credentials = { User_name: ' test-user ', Mobile_number: '6000000100', Password: 'valid-fixture-password' };

test('new accounts default to Viewer and only explicitly selected administrators get full access', () => {
  const user = parseAccount(credentials);
  assert.equal(user.User_name, 'test-user');
  assert.equal(user.Mobile_number, 6000000100);
  assert.equal(user.role, 'viewer');
  assert.deepEqual(user.permissions, ROLE_DEFAULTS.viewer);

  const administrator = parseAccount({ ...credentials, role: 'admin', permissions: { canManageUsers: false } });
  assert.equal(administrator.role, 'admin');
  assert.deepEqual(administrator.permissions, ROLE_DEFAULTS.admin);
});

test('validated custom permissions persist without changing the account role', () => {
  const user = parseAccount({
    ...credentials,
    role: 'sales',
    permissions: { canManageLeads: false, canManageUsers: true, canManageProducts: 'true', unknown: true },
  });
  assert.deepEqual(user.permissions, { ...ROLE_DEFAULTS.sales, canManageLeads: false, canManageUsers: true });

  const edited = parseAccount({ User_name: 'renamed', Password: '' }, user);
  assert.equal(edited.Password, undefined);
  assert.equal(edited.role, 'sales');
  assert.deepEqual(edited.permissions, user.permissions);
});

test('creation validates names, mobile numbers, passwords, and roles', () => {
  for (const [field, value, message] of [
    ['User_name', ' ', /username/],
    ['Mobile_number', '123', /mobile/],
    ['Password', 'password', /password/],
    ['role', '__proto__', /role/],
  ]) {
    assert.throws(() => parseAccount({ ...credentials, [field]: value }), message);
  }
});

test('only administrators can write accounts even with delegated account access', () => {
  const delegate = { role: 'manager', permissions: { canManageUsers: true } };
  assert.equal(canAccessAccounts(delegate, 'GET'), true);
  assert.equal(canAccessAccounts({ role: 'viewer' }, 'GET'), false);
  for (const method of ['POST', 'PUT', 'DELETE']) {
    assert.equal(canAccessAccounts(delegate, method), false);
    assert.equal(canAccessAccounts({ role: 'admin' }, method), true);
  }
});

test('studio grants are separately opt-in, boolean, and limited to Manager and Staff accounts', async () => {
  const {visibleNavigation} = await import('../../IDFrontend/src/components/admin/workspaceNavigation.mjs');
  const items = [
    { key: 'wedding-pdfs', permission: 'canManageWeddingPdfStudio' },
    { key: 'einvite', permission: 'canManageInvitationStudio' },
    { key: 'calendar', permission: 'canManageUsers' },
  ];
  for (const role of ['manager', 'staff', 'viewer', 'sales']) {
    assert.equal(ROLE_DEFAULTS[role].canManageWeddingPdfStudio, false);
    assert.equal(ROLE_DEFAULTS[role].canManageInvitationStudio, false);
    const account = parseAccount({ ...credentials, role, permissions: {
      canManageWeddingPdfStudio: true, canManageInvitationStudio: 'true', canManageUsers: true,
    }});
    assert.equal(account.permissions.canManageWeddingPdfStudio, ['manager','staff'].includes(role));
    assert.equal(account.permissions.canManageInvitationStudio, false);
    assert.deepEqual(visibleNavigation(items, account).map(item => item.key),
      ['manager','staff'].includes(role) ? ['wedding-pdfs'] : []);
  }
  assert.deepEqual(visibleNavigation(items, { role: 'admin' }).map(item => item.key),
    ['wedding-pdfs','einvite','calendar']);
});

test('Calendar artwork review opt-in never opens the full Calendar admin', async () => {
  const { visibleNavigation } = await import('../../IDFrontend/src/components/admin/workspaceNavigation.mjs');
  const items = [
    { key: 'calendar', permission: 'canManageUsers' },
    { key: 'calendar-artwork-review', permission: 'canReviewCalendarArtwork' },
  ];
  for (const role of ['manager', 'staff', 'sales', 'viewer']) {
    assert.equal(parseAccount({...credentials, role}).permissions.canReviewCalendarArtwork, false);
    const account = parseAccount({...credentials, role, permissions:{
      canReviewCalendarArtwork: true, canManageUsers: true,
    }});
    assert.deepEqual(visibleNavigation(items, account).map(v => v.key),
      ['manager','staff'].includes(role) ? ['calendar-artwork-review'] : []);
  }
});
