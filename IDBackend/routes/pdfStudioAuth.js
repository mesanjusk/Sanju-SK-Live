import express from 'express';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import Users from '../models/User.js';
import { verifyToken } from '../utils/authMiddleware.js';
import { createStudioSessionHandlers } from '../utils/studioSessions.js';

const router = express.Router();
const handlers = createStudioSessionHandlers({
  jwt,
  getSecret: () => process.env.JWT_SECRET,
  isAccountId: value => mongoose.isValidObjectId(value),
  readAccount: id => Users.findById(id).select('role User_name isActive permissions').lean(),
  secure: process.env.NODE_ENV === 'production',
});

router.use((_req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  next();
});
router.post('/session', verifyToken, handlers.issuePdf);
router.post('/invitation/session', verifyToken, handlers.issueInvitation);
router.delete('/session', handlers.clear);
router.post('/verify', handlers.verifyPdf);
router.post('/invitation/verify', handlers.verifyInvitation);
router.post('/calendar-review/session', verifyToken, handlers.issueCalendarReview);
router.post('/calendar-review/verify', handlers.verifyCalendarReview);

export default router;
