import express from 'express';
import mongoose from 'mongoose';
import Order from '../models/Order.js';
import { verifyToken } from '../utils/authMiddleware.js';
import { canViewWorkspacePayments, parseWorkspacePaymentQuery, workspacePaymentFields, workspacePaymentPage, workspacePaymentsLimit } from '../utils/workspacePayments.js';

const router = express.Router();
router.get('/', (req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  res.locals.paymentQuery = parseWorkspacePaymentQuery(req.query);
  if (!res.locals.paymentQuery) return res.status(400).json({ message: 'Invalid payments page or order ID.' });
  return next();
}, verifyToken, async (req, res) => {
  if (!canViewWorkspacePayments(req.user)) return res.status(403).json({ message: 'Payments access is not permitted.' });
  const { before, order } = res.locals.paymentQuery;
  const filter = order ? { _id: new mongoose.Types.ObjectId(order) }
    : before ? { _id: { $lt: new mongoose.Types.ObjectId(before) } } : {};
  try {
    const rows = await Order.aggregate([
      { $match: filter }, { $sort: { _id: -1 } }, { $limit: workspacePaymentsLimit },
      { $project: workspacePaymentFields },
    ]).hint('_id_').option({ maxTimeMS: 1500 }).exec();
    return res.json(workspacePaymentPage(rows));
  } catch {
    return res.status(503).json({ message: 'Payments are temporarily unavailable.' });
  }
});
export default router;
