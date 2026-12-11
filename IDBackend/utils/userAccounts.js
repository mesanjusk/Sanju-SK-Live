export const ROLE_DEFAULTS = {
  admin:   { canViewDashboard: true, canViewAnalytics: true, canManageProducts: true, canManageOrders: true, canManageCategories: true, canManageBanners: true, canManageLeads: true, canManageUsers: true, canManageSettings: true, canManageWhatsApp: true, canManageWeddingPdfStudio: true, canManageInvitationStudio: true, canReviewCalendarArtwork: true },
  manager: { canViewDashboard: true, canViewAnalytics: true, canManageProducts: true, canManageOrders: true, canManageCategories: true, canManageBanners: true, canManageLeads: true, canManageUsers: false, canManageSettings: false, canManageWhatsApp: true, canManageWeddingPdfStudio: false, canManageInvitationStudio: false, canReviewCalendarArtwork: false },
  staff:   { canViewDashboard: true, canViewAnalytics: false, canManageProducts: false, canManageOrders: true, canManageCategories: false, canManageBanners: false, canManageLeads: false, canManageUsers: false, canManageSettings: false, canManageWhatsApp: false, canManageWeddingPdfStudio: false, canManageInvitationStudio: false, canReviewCalendarArtwork: false },
  sales:   { canViewDashboard: true, canViewAnalytics: true, canManageProducts: false, canManageOrders: false, canManageCategories: false, canManageBanners: false, canManageLeads: true, canManageUsers: false, canManageSettings: false, canManageWhatsApp: false, canManageWeddingPdfStudio: false, canManageInvitationStudio: false, canReviewCalendarArtwork: false },
  designer:   { canViewDashboard: true, canViewAnalytics: false, canManageProducts: false, canManageOrders: false, canManageCategories: false, canManageBanners: false, canManageLeads: false, canManageUsers: false, canManageSettings: false, canManageWhatsApp: false, canManageWeddingPdfStudio: false, canManageInvitationStudio: false, canReviewCalendarArtwork: false },
  production: { canViewDashboard: true, canViewAnalytics: false, canManageProducts: false, canManageOrders: true, canManageCategories: false, canManageBanners: false, canManageLeads: false, canManageUsers: false, canManageSettings: false, canManageWhatsApp: false, canManageWeddingPdfStudio: false, canManageInvitationStudio: false, canReviewCalendarArtwork: false },
  accounts:   { canViewDashboard: true, canViewAnalytics: true, canManageProducts: false, canManageOrders: false, canManageCategories: false, canManageBanners: false, canManageLeads: false, canManageUsers: false, canManageSettings: false, canManageWhatsApp: false, canManageWeddingPdfStudio: false, canManageInvitationStudio: false, canReviewCalendarArtwork: false },
  viewer:  { canViewDashboard: true, canViewAnalytics: true, canManageProducts: false, canManageOrders: false, canManageCategories: false, canManageBanners: false, canManageLeads: false, canManageUsers: false, canManageSettings: false, canManageWhatsApp: false, canManageWeddingPdfStudio: false, canManageInvitationStudio: false, canReviewCalendarArtwork: false },
};

const studioPermissionKeys = ['canManageWeddingPdfStudio', 'canManageInvitationStudio', 'canReviewCalendarArtwork'];
const canReceiveStudioGrant = role => ['manager', 'staff', 'designer', 'production'].includes(role);

export function canAccessWorkspaceStudio(account, permission) {
  if (!studioPermissionKeys.includes(permission) || !account || account.isActive === false) return false;
  return account.role === 'admin' || (canReceiveStudioGrant(account.role) && account.permissions?.[permission] === true);
}

export function permissionsFor(role, saved) {
  if (!Object.hasOwn(ROLE_DEFAULTS, role)) return {};
  const defaults = ROLE_DEFAULTS[role];
  if (role === 'admin') return { ...defaults };
  return Object.fromEntries(Object.keys(defaults).map(key => {
    if (studioPermissionKeys.includes(key) && !canReceiveStudioGrant(role)) return [key, false];
    if (typeof saved?.[key] === 'boolean') return [key, saved[key]];
    // Keep the historical catalogue-to-orders fallback for existing accounts.
    if (key === 'canManageOrders' && role !== 'staff' && saved?.canManageProducts === true) return [key, true];
    return [key, defaults[key]];
  }));
}

export function parseAccount(body, current) {
  body ??= {};
  const username = body.User_name ?? current?.User_name;
  const mobile = body.Mobile_number ?? current?.Mobile_number;
  const password = body.Password;
  const role = body.role ?? current?.role ?? (current ? 'admin' : 'viewer');
  const sameMobile = current && String(mobile) === String(current.Mobile_number);

  if (typeof username !== 'string' || !username.trim() || username.trim().length > 150) {
    throw new Error('Enter a username of up to 150 characters.');
  }
  if (!sameMobile && (!['number', 'string'].includes(typeof mobile) ||
      !/^\d{7,15}$/.test(String(mobile).trim()) || Number(mobile) === 0)) {
    throw new Error('Enter a mobile number with 7 to 15 digits.');
  }
  if ((!current || (password !== undefined && password !== '')) &&
      (typeof password !== 'string' || password.length < 12 || password.length > 512 || !password.trim())) {
    throw new Error('Use a password between 12 and 512 characters.');
  }
  if (typeof role !== 'string' || !Object.hasOwn(ROLE_DEFAULTS, role)) {
    throw new Error('Choose a valid account role.');
  }

  const User_name = typeof current?.User_name === 'string' && username === current.User_name
    ? username
    : username.trim();
  const permissions = permissionsFor(role, body.permissions ?? (role === current?.role ? current.permissions : undefined));
  return { User_name, Mobile_number: sameMobile ? current.Mobile_number : Number(mobile), Password: password || undefined, role, permissions };
}

export function canAccessAccounts(user, method) {
  if (user?.role === 'admin') return true;
  return (method === 'GET' || method === 'HEAD') && user?.permissions?.canManageUsers === true;
}
