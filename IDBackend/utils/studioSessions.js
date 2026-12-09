import { canAccessWorkspaceStudio } from './userAccounts.js';

const pdf = { cookie: 'sk_pdf_studio', purpose: 'wedding-pdf-studio', permission: 'canManageWeddingPdfStudio' };
const invite = { cookie: 'sk_invite_admin', purpose: 'einvite-admin-workspace', permission: 'canManageInvitationStudio' };
const calendarReview = { cookie: 'sk_calendar_artwork_review', purpose: 'calendar-artwork-review', permission: 'canReviewCalendarArtwork' };
// The embedded full Calendar uses a separate host-only cookie from the
// read-only artwork review. A workspace logout must expire both.
const fullCalendarCookie = 'sk_admin';
const issuer = 'sk-digital-admin';

export function createStudioSessionHandlers({
  jwt, getSecret, isAccountId, readAccount, secure, nowSeconds = () => Math.floor(Date.now() / 1000),
}) {
  const options = { httpOnly: true, sameSite: 'strict', secure, path: '/' };
  async function activeStudioAccount(id, scope) {
    const account = await readAccount(id);
    return canAccessWorkspaceStudio(account, scope.permission) ? account : null;
  }
  function issueSession(scope) {
    return async (req, res) => {
      const id = req.user?.id;
      if (!isAccountId(id)) return res.sendStatus(401);
      // Re-read the account: a bearer obtained before permission revocation
      // must not mint a new studio cookie.
      try { if (!(await activeStudioAccount(id, scope))) return res.sendStatus(403); }
      catch { return res.sendStatus(503); }
      const now = nowSeconds();
      const exp = Math.min(req.user.exp, now + 8 * 3600);
      if (!Number.isSafeInteger(exp) || exp <= now) return res.sendStatus(401);
      const secret = getSecret();
      if (!secret) return res.sendStatus(503);
      const token = jwt.sign({ purpose: scope.purpose, exp }, secret, {
        algorithm: 'HS256', audience: scope.purpose, issuer, subject: String(id),
      });
      return res.cookie(scope.cookie, token, { ...options, maxAge: (exp - now) * 1000 }).sendStatus(204);
    };
  }
  function verifySession(scope) {
    return async (req, res) => {
      const token = req.get('authorization')?.match(/^Bearer (\S+)$/)?.[1];
      const secret = getSecret();
      if (!secret || !token || token.length > 4096) return res.sendStatus(401);
      let claims;
      try {
        claims = jwt.verify(token, secret, { algorithms: ['HS256'], audience: scope.purpose, issuer });
        if (claims.purpose !== scope.purpose || !isAccountId(claims.sub)) return res.sendStatus(401);
      } catch { return res.sendStatus(401); }
      try {
        const account = await activeStudioAccount(claims.sub, scope);
        if (!account) return res.sendStatus(403);
        return res.json(scope === invite ? { id: claims.sub, name: account.User_name } : scope === calendarReview ? { ok: true } : { name: account.User_name });
      } catch { return res.sendStatus(503); }
    };
  }
  return {
    issuePdf: issueSession(pdf),
    issueInvitation: issueSession(invite),
    verifyPdf: verifySession(pdf),
    verifyInvitation: verifySession(invite),
    issueCalendarReview: issueSession(calendarReview),
    verifyCalendarReview: verifySession(calendarReview),
    clear: (_req, res) => res.clearCookie(pdf.cookie, options).clearCookie(invite.cookie, options)
      .clearCookie(calendarReview.cookie, options).clearCookie(fullCalendarCookie, options).sendStatus(204),
  };
}
