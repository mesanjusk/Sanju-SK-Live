import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import Users from '../models/User.js';
import { createWorkspaceSessionVerifier } from './workspaceAuthentication.js';

const JWT_SECRET = process.env.JWT_SECRET;
if(!JWT_SECRET)console.error('JWT_SECRET is required for protected administrator routes.');

export function generateToken(payload) {
  if(!JWT_SECRET)throw new Error('Admin JWT signing secret is not configured');
  return jwt.sign(payload, JWT_SECRET, { expiresIn: '7d' });
}

export const verifyToken = createWorkspaceSessionVerifier({
  hasAdministrator: () => Users.exists({ role: 'admin' }),
  configured: () => Boolean(JWT_SECRET),
  verifyBearer: token => jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] }),
  isAccountId: id => mongoose.isValidObjectId(id),
  readAccount: id => Users.findById(id).select('User_name role permissions isActive grants denies').lean(),
});
