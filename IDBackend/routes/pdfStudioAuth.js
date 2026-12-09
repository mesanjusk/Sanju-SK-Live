import express from 'express';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import Users from '../models/User.js';
import { verifyToken } from '../utils/authMiddleware.js';

const router = express.Router();
const pdf = { cookie: 'sk_pdf_studio', purpose: 'wedding-pdf-studio' };
const invite = { cookie: 'sk_invite_admin', purpose: 'einvite-admin-workspace' };
const options = { httpOnly: true, sameSite: 'strict', secure: process.env.NODE_ENV === 'production', path: '/' };
const issuer = 'sk-digital-admin';

router.use((_req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  next();
});

async function activeWorkspaceAdmin(id) {
  const account = await Users.findById(id).select('role User_name isActive').lean();
  return account?.role === 'admin' && account.isActive !== false ? account : null;
}

function issueSession(scope) {
  return async (req, res) => {
    if (req.user.role !== 'admin') return res.sendStatus(403);
    if (scope === invite) {
      try { if (!(await activeWorkspaceAdmin(req.user.id))) return res.sendStatus(403); }
      catch { return res.sendStatus(503); }
    }
    const now = Math.floor(Date.now() / 1000);
    const exp = Math.min(req.user.exp, now + 8 * 3600);
    if (!Number.isSafeInteger(exp) || exp <= now) return res.sendStatus(401);
    const token = jwt.sign({ purpose: scope.purpose, exp }, process.env.JWT_SECRET, {
      algorithm: 'HS256', audience: scope.purpose, issuer, subject: String(req.user.id),
    });
    return res.cookie(scope.cookie, token, { ...options, maxAge: (exp - now) * 1000 }).sendStatus(204);
  };
}

router.post('/session', verifyToken, issueSession(pdf));
router.post('/invitation/session', verifyToken, issueSession(invite));

router.delete('/session', (_req, res) => res
  .clearCookie(pdf.cookie, options).clearCookie(invite.cookie, options).sendStatus(204));

function verifySession(scope) {
  return async (req, res) => {
    const token = req.get('authorization')?.match(/^Bearer (\S+)$/)?.[1];
    if (!process.env.JWT_SECRET || !token || token.length > 4096) return res.sendStatus(401);
    let claims;
    try {
      claims = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'], audience: scope.purpose, issuer });
      if (claims.purpose !== scope.purpose || !mongoose.isValidObjectId(claims.sub)) return res.sendStatus(401);
    } catch { return res.sendStatus(401); }
    try {
      const account = await activeWorkspaceAdmin(claims.sub);
      if (!account) return res.sendStatus(403);
      return res.json(scope === invite ? { id: claims.sub, name: account.User_name } : { name: account.User_name });
    } catch { return res.sendStatus(503); }
  };
}

router.post('/verify', verifySession(pdf));
router.post('/invitation/verify', verifySession(invite));

export default router;
