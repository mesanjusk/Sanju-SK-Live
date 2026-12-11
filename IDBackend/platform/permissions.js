// One permission catalogue for every module (catalogue, media, studio, orders,
// production, accounts and staff). Permissions are checked on the server; the
// admin UI only uses them to hide controls.
//
// Existing accounts store the older `canManage*` flags. `legacyBridge` maps
// those flags onto the granular permissions so nothing breaks while screens
// move to the new keys.

export const PERMISSIONS = Object.freeze([
  'dashboard.view',
  'products.view',
  'products.create',
  'products.edit',
  'products.delete',
  'products.publish',
  'media.manage',
  'designs.edit',
  'templates.manage',
  'ai.generate',
  'orders.create',
  'orders.assign',
  'orders.approve_customer',
  'production.print',
  'delivery.digital',
  'payments.manage',
  'staff.manage',
  'reports.view',
  'settings.manage',
]);

const ALL = new Set(PERMISSIONS);

export const ROLES = Object.freeze({
  admin: { label: 'Administrator', permissions: [...PERMISSIONS] },
  manager: {
    label: 'Manager',
    permissions: PERMISSIONS.filter(p => !['staff.manage', 'settings.manage', 'ai.generate'].includes(p)),
  },
  designer: {
    label: 'Designer',
    permissions: ['dashboard.view', 'products.view', 'media.manage', 'designs.edit', 'templates.manage', 'orders.approve_customer'],
  },
  production: {
    label: 'Production staff',
    permissions: ['dashboard.view', 'products.view', 'production.print', 'delivery.digital'],
  },
  sales: {
    label: 'Sales staff',
    permissions: ['dashboard.view', 'products.view', 'orders.create', 'orders.approve_customer', 'reports.view'],
  },
  accounts: {
    label: 'Accounts staff',
    permissions: ['dashboard.view', 'products.view', 'payments.manage', 'reports.view'],
  },
  viewer: { label: 'Read-only', permissions: ['dashboard.view', 'products.view', 'reports.view'] },
  customer: { label: 'Customer', permissions: [] },
});

// Older roles kept in existing user documents.
const ROLE_ALIASES = { staff: 'production' };

export function normalizeRole(role) {
  const name = ROLE_ALIASES[role] ?? role;
  return Object.hasOwn(ROLES, name) ? name : null;
}

// Legacy flag -> granular permissions it implies.
export const LEGACY_BRIDGE = Object.freeze({
  canViewDashboard: ['dashboard.view'],
  canViewAnalytics: ['reports.view'],
  canManageProducts: ['products.view', 'products.create', 'products.edit', 'products.publish', 'media.manage', 'designs.edit', 'templates.manage'],
  canManageCategories: ['products.edit'],
  canManageOrders: ['orders.create', 'orders.assign', 'orders.approve_customer', 'production.print', 'delivery.digital'],
  canManageUsers: ['staff.manage'],
  canManageSettings: ['settings.manage'],
  canManageWeddingPdfStudio: ['designs.edit', 'delivery.digital'],
  canManageInvitationStudio: ['designs.edit', 'delivery.digital'],
  canReviewCalendarArtwork: ['orders.approve_customer'],
});

/**
 * Effective permissions for an account. Explicit `grants` (granular keys)
 * add to the role; explicit `denies` remove. Inactive accounts get nothing.
 */
export function effectivePermissions(account) {
  if (!account || account.isActive === false) return new Set();
  const role = normalizeRole(account.role);
  if (!role) return new Set();
  if (role === 'admin') return new Set(PERMISSIONS);
  const out = new Set(ROLES[role].permissions);
  const legacy = account.permissions ?? {};
  for (const [flag, implied] of Object.entries(LEGACY_BRIDGE)) {
    if (legacy[flag] === true) implied.forEach(p => out.add(p));
  }
  for (const p of account.grants ?? []) if (ALL.has(p)) out.add(p);
  for (const p of account.denies ?? []) out.delete(p);
  return out;
}

export function can(account, permission) {
  if (!ALL.has(permission)) throw new Error('Unknown permission: ' + permission);
  return effectivePermissions(account).has(permission);
}

/** Validate a staff permission change; never lets anyone grant unknown keys. */
export function parsePermissionChange(body) {
  const list = value => {
    if (value === undefined) return [];
    if (!Array.isArray(value) || value.length > PERMISSIONS.length) throw new Error('Invalid permission list.');
    const unique = [...new Set(value)];
    if (unique.some(p => !ALL.has(p))) throw new Error('Unknown permission.');
    return unique;
  };
  const role = normalizeRole(body?.role);
  if (!role || role === 'customer') throw new Error('Choose a valid staff role.');
  return { role, grants: list(body.grants), denies: list(body.denies) };
}

/** Express middleware factory. `verify` authenticates and sets req.user. */
export function requirePermission(verify, permission) {
  if (!ALL.has(permission)) throw new Error('Unknown permission: ' + permission);
  return (req, res, next) => verify(req, res, () => {
    if (can(req.user, permission)) return next();
    res.status(403).json({ message: 'Not authorized for this action.' });
  });
}
