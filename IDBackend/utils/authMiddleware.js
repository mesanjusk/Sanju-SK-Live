import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import Users from '../models/User.js';
import { permissionsFor } from './userAccounts.js';

const JWT_SECRET = process.env.JWT_SECRET;
if(!JWT_SECRET)console.error('JWT_SECRET is required for protected administrator routes.');

export function generateToken(payload) {
  if(!JWT_SECRET)throw new Error('Admin JWT signing secret is not configured');
  return jwt.sign(payload, JWT_SECRET, { expiresIn: '7d' });
}

export async function verifyToken(req, res, next) {
  if(!JWT_SECRET)return res.status(503).json({message:'Admin authentication is not configured.'});
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;

  if (!token) {
    return res.status(401).json({ success: false, status: 'fail', message: 'Authorization token is required', path: req.path + (req.query ? '?' + new URLSearchParams(req.query).toString() : '') });
  }

  let claims;
  try {
    claims = jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] });
  } catch {
    return res.status(401).json({ success: false, status: 'fail', message: 'Invalid or expired token' });
  }
  if (claims?.aud || claims?.purpose || !mongoose.isValidObjectId(claims?.id)) {
    return res.status(401).json({ message: 'Invalid admin session' });
  }

  try {
    const account = await Users.findById(claims.id).select('User_name role permissions').lean();
    if (!account) return res.status(401).json({ message: 'Account is no longer active.' });
    const role = account.role || 'admin';
    req.user = { ...claims, username: account.User_name, role, permissions: permissionsFor(role, account.permissions) };
  } catch {
    return res.status(503).json({ message: 'Admin authentication is temporarily unavailable.' });
  }
  next();
}
