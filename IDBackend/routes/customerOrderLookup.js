import express from 'express';
import mongoose from 'mongoose';
import Order from '../models/Order.js';
import User from '../models/User.js';
import { verifyToken } from '../utils/authMiddleware.js';
import { canLookupCustomerOrders, createCustomerLookupLimit, customerHistoryLimit, customerOrderPage, lookUpCustomerOrderInput } from '../utils/customerOrderLookup.js';

const router = express.Router();
const allowedLookup = createCustomerLookupLimit();
// POST keeps the lookup number out of query strings, URLs, and browser history.
router.post('/lookup',
  (req, res, next) => {
    res.set('Cache-Control', 'private, no-store');
    // Never put, or reflect, a contact number in the query string.
    if (Object.keys(req.query).length) return res.status(400).json({ message: 'Use the lookup form.' });
    return next();
  },
  verifyToken,
  async (req, res, next) => {
    if (!canLookupCustomerOrders(req.user)) return res.status(403).json({ message: 'Customer history access is not permitted.' });
    if (!allowedLookup(String(req.user.id))) {
      return res.set('Retry-After', '60').status(429).json({ message: 'Too many lookups. Please wait a minute and try again.' });
    }
    try {
      const account = await User.findById(req.user.id).select({ role: 1, permissions: 1, isActive: 1 }).lean().maxTimeMS(1500);
      if (!canLookupCustomerOrders(account)) return res.status(403).json({ message: 'Customer history access is not permitted.' });
    } catch {
      return res.status(503).json({ message: 'Account permissions could not be checked.' });
    }
    return next();
  },
  express.json({ limit: '2kb' }),
  async (req, res) => {
    const lookup = lookUpCustomerOrderInput(req.body);
    if (!lookup) return res.status(400).json({ message: 'Enter an exact Indian mobile number and a valid page cursor.' });
    const query = { 'customer.phone': lookup.phone };
    if (lookup.before) query._id = { $lt: new mongoose.Types.ObjectId(lookup.before) };
    try {
      const rows = await Order.find(query)
        .select({ _id: 1, 'customer.name': 1, createdAt: 1, workflowStatus: 1 })
        .sort({ _id: -1 }).hint({ 'customer.phone': 1, _id: -1 }).limit(customerHistoryLimit).lean().maxTimeMS(1500);
      return res.json(customerOrderPage(rows));
    } catch {
      return res.status(503).json({ message: 'Customer history is temporarily unavailable.' });
    }
  });
router.use((err, _req, res, next) => {
  if (err?.type === 'entity.too.large' || err?.type === 'entity.parse.failed') {
    return res.status(err.type === 'entity.too.large' ? 413 : 400).json({ message: 'Invalid lookup request.' });
  }
  return next(err);
});
export default router;
