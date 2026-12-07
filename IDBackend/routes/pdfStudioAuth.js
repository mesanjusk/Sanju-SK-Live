import express from 'express';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import Users from '../models/User.js';
import { verifyToken } from '../utils/authMiddleware.js';

const router = express.Router();
const cookie = 'sk_pdf_studio';
const purpose = 'wedding-pdf-studio';
const options = { httpOnly: true, sameSite: 'strict', secure: process.env.NODE_ENV === 'production', path: '/' };
const signing = { algorithm: 'HS256', audience: purpose, issuer: 'sk-digital-admin' };

router.use((_req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  next();
});

router.post('/session', verifyToken, (req, res) => {
  if (req.user.role !== 'admin') return res.sendStatus(403);
  const now = Math.floor(Date.now() / 1000);
  const exp = Math.min(req.user.exp, now + 8 * 3600);
  if (!Number.isSafeInteger(exp) || exp <= now) return res.sendStatus(401);
  const token = jwt.sign({ purpose, exp }, process.env.JWT_SECRET, { ...signing, subject: String(req.user.id) });
  return res.cookie(cookie, token, { ...options, maxAge: (exp - now) * 1000 }).sendStatus(204);
});

router.delete('/session', (_req, res) => res.clearCookie(cookie, options).sendStatus(204));

router.post('/verify', async (req, res) => {
  const token = req.get('authorization')?.match(/^Bearer (\S+)$/)?.[1];
  if (!process.env.JWT_SECRET || !token || token.length > 4096) return res.sendStatus(401);
  let claims;
  try {
    claims = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'], audience: purpose, issuer: signing.issuer });
    if (claims.purpose !== purpose || !mongoose.isValidObjectId(claims.sub)) return res.sendStatus(401);
  } catch { return res.sendStatus(401); }
  try {
    const account = await Users.findById(claims.sub).select('role User_name').lean();
    if (account?.role !== 'admin') return res.sendStatus(403);
    return res.json({ name: account.User_name });
  } catch { return res.sendStatus(503); }
});

export default router;
