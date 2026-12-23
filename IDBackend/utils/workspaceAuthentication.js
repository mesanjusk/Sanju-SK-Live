import { permissionsFor } from './userAccounts.js';

/** Missing isActive is supported for legacy accounts; invalid stored values fail closed. */
export function isWorkspaceAccountActive(account) {
  return Boolean(account && (account.isActive === undefined || account.isActive === true));
}

/**
 * An account without a saved role gets the least access. The one exception keeps an
 * old database usable: until any account is saved as admin, such an account still is one.
 */
export async function resolveRole(account, hasAdministrator) {
  if (account.role) return account.role;
  return await hasAdministrator() ? 'viewer' : 'admin';
}

// Checked when the username is unknown, so both failures take the same time.
const UNKNOWN_ACCOUNT_HASH = 'scrypt$' + '0'.repeat(32) + '$' + '0'.repeat(128);

export function createWorkspaceLogin({ hasAdministrator = async () => true, findAccount, checkPassword, upgradeLegacyPassword, mintToken, logFailure }) {
  return async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const { User_name, Password } = req.body ?? {};
    if (typeof User_name !== 'string' || !User_name.trim() || User_name.length > 150 ||
        typeof Password !== 'string' || !Password || Password.length > 512) {
      return res.status(400).json({ status: 'invalid', message: 'Enter a valid username and password.' });
    }
    try {
      const user = await findAccount(User_name);
      if (!user) {
        checkPassword(Password, UNKNOWN_ACCOUNT_HASH);
        return res.json({ status: 'invalid', message: 'Invalid credentials.' });
      }
      if (!isWorkspaceAccountActive(user) || !checkPassword(Password, user.Password)) {
        return res.json({ status: 'invalid', message: 'Invalid credentials.' });
      }
      if (!user.Password.startsWith('scrypt$') && !await upgradeLegacyPassword(user, Password)) {
        return res.json({ status: 'invalid', message: 'Invalid credentials.' });
      }

      const role = await resolveRole(user, hasAdministrator);
      const permissions = permissionsFor(role, user.permissions);
      const token = mintToken({ id: user._id, username: user.User_name, role, permissions });
      return res.json({
        status: 'exist', token, role, permissions,
        userGroup: user.User_group,
        userMobile: user.Mobile_number,
      });
    } catch {
      logFailure();
      return res.json({ status: 'fail' });
    }
  };
}

export function createWorkspaceSessionVerifier({ hasAdministrator = async () => true, configured, verifyBearer, isAccountId, readAccount }) {
  return async (req, res, next) => {
    if (!configured()) return res.status(503).json({message:'Admin authentication is not configured.'});
    const authHeader = req.headers.authorization;
    const token = typeof authHeader === 'string' && authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
    if (!token) {
      return res.status(401).json({ success: false, status: 'fail', message: 'Authorization token is required',
        path: req.path + (req.query ? '?' + new URLSearchParams(req.query).toString() : '') });
    }

    let claims;
    try {
      claims = verifyBearer(token);
    } catch {
      return res.status(401).json({ success: false, status: 'fail', message: 'Invalid or expired token' });
    }
    if (!claims || claims.aud || claims.purpose || !isAccountId(claims.id)) {
      return res.status(401).json({ message: 'Invalid admin session' });
    }

    try {
      const account = await readAccount(claims.id);
      if (!isWorkspaceAccountActive(account)) return res.status(401).json({ message: 'Account is no longer active.' });
      const role = await resolveRole(account, hasAdministrator);
      req.user = { ...claims, username: account.User_name, role, permissions: permissionsFor(role, account.permissions),
        grants: Array.isArray(account.grants) ? account.grants : [], denies: Array.isArray(account.denies) ? account.denies : [] };
    } catch {
      return res.status(503).json({ message: 'Admin authentication is temporarily unavailable.' });
    }
    next();
  };
}
