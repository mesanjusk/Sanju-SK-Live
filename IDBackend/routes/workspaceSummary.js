import express from 'express';
import Listing from '../models/Listing.js';
import Category from '../models/Category.js';
import Subcategory from '../models/Subcategory.js';
import Banner from '../models/Banner.js';
import Lead from '../models/Lead.js';
import { verifyToken } from '../utils/authMiddleware.js';
import { createWorkspaceSummary } from '../utils/workspaceSummary.js';

const router = express.Router();
const count = model => filter => {
  const query = model.countDocuments(filter).maxTimeMS(1500);
  if (Object.keys(filter).length === 0) query.hint('_id_');
  return query.exec();
};
const summarize = createWorkspaceSummary({
  products: count(Listing), categories: count(Category), subcategories: count(Subcategory),
  banners: count(Banner), leads: count(Lead), leadsToday: count(Lead), newLeads: count(Lead),
});

router.get('/summary', (_req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  next();
}, verifyToken, async (req, res) => {
  const summary = await summarize(req.user);
  if (!summary) return res.status(403).json({ message: 'Workspace access required.' });
  return res.json(summary);
});
export default router;
