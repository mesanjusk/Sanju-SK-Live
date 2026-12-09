const pdf = { cookie: 'sk_pdf_studio', purpose: 'wedding-pdf-studio' };
const invite = { cookie: 'sk_invite_admin', purpose: 'einvite-admin-workspace' };
const issuer = 'sk-digital-admin';

export function createStudioSessionHandlers({
  jwt, getSecret, isAccountId, readAccount, secure, nowSeconds = () => Math.floor(Date.now() / 1000),
}) {
  const options = { httpOnly: true, sameSite: 'strict', secure, path: '/' };
  async function activeWorkspaceAdmin(id) {
    const account = await readAccount(id);
    return account?.role === 'admin' && account.isActive !== false ? account : null;
  }
  function issueSession(scope) {
    return async (req, res) => {
      if (req.user.role !== 'admin') return res.sendStatus(403);
      if (scope === invite) {
        try { if (!(await activeWorkspaceAdmin(req.user.id))) return res.sendStatus(403); }
        catch { return res.sendStatus(503); }
      }
      const now = nowSeconds();
      const exp = Math.min(req.user.exp, now + 8 * 3600);
      if (!Number.isSafeInteger(exp) || exp <= now) return res.sendStatus(401);
      const secret = getSecret();
      if (!secret) return res.sendStatus(503);
      const token = jwt.sign({ purpose: scope.purpose, exp }, secret, {
        algorithm: 'HS256', audience: scope.purpose, issuer, subject: String(req.user.id),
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
        const account = await activeWorkspaceAdmin(claims.sub);
        if (!account) return res.sendStatus(403);
        return res.json(scope === invite ? { id: claims.sub, name: account.User_name } : { name: account.User_name });
      } catch { return res.sendStatus(503); }
    };
  }
  return {
    issuePdf: issueSession(pdf),
    issueInvitation: issueSession(invite),
    verifyPdf: verifySession(pdf),
    verifyInvitation: verifySession(invite),
    clear: (_req, res) => res.clearCookie(pdf.cookie, options).clearCookie(invite.cookie, options).sendStatus(204),
  };
}
