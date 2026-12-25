import express from 'express';
import mongoose from 'mongoose';
import Lead from '../models/Lead.js';
import Listing from '../models/Listing.js';
import { verifyToken } from '../utils/authMiddleware.js';
import { rateLimit } from '../platform/rateLimit.js';
import { escapeRegex } from '../utils/whatsappWebhook.js';
import { LeadInputError, parseEnquiry, recordEnquiry, stageOf, LEAD_STAGES } from '../platform/storefront/leads.js';

const router = express.Router();
const publicLimit = rateLimit({ windowMs: 10 * 60_000, max: 12 });
// The fields staff may edit here. Nothing else in a request body is stored.
const EDITABLE = ['name', 'phone', 'productName', 'message', 'notes'];

/** The existing Leads screen adds one by hand: signed-in staff keep every field of that form. */
function staffCreate(req, res, next) {
  if (!req.headers.authorization || req.body?.source !== 'manual') return next();
  return verifyToken(req, res, async () => {
    if (req.user?.role !== 'admin' && req.user?.permissions?.canManageLeads !== true) return next();
    try {
      const body = req.body || {}, text = (key) => String(body[key] ?? '').slice(0, 2000);
      const lead = await Lead.create({ name: text('name'), phone: text('phone'), productName: text('productName'), message: text('message'), notes: text('notes'), source: 'manual', status: body.status || 'new',
        ...(mongoose.isValidObjectId(body.assignedTo) ? { assignedTo: body.assignedTo } : {}) });
      return res.status(201).json({ success: true, result: lead });
    } catch (err) {
      return res.status(err?.name === 'ValidationError' ? 422 : 503).json({ success: false, message: 'Could not save this lead.' });
    }
  });
}

// GET /api/leads - list all leads with filters
router.get('/', async (req, res) => {
  try {
    const { status, source, assignedTo, search, page = 1, limit = 50 } = req.query;
    const filter = {};
    // String() keeps query operators such as status[$ne] out of the filter.
    if (status)     filter.status = String(status);
    if (source)     filter.source = String(source);
    if (assignedTo && mongoose.isValidObjectId(String(assignedTo))) filter.assignedTo = String(assignedTo);
    if (search) {
      const rx = { $regex: escapeRegex(String(search).slice(0, 80)), $options: 'i' };
      filter.$or = [{ phone: rx }, { name: rx }, { productName: rx }, { message: rx }];
    }

    const total = await Lead.countDocuments(filter);
    const leads = await Lead.find(filter)
      .populate('assignedTo', 'User_name role')
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(Number(limit));

    res.json({ success: true, result: leads, total, page: Number(page), limit: Number(limit) });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Leads are not available right now.' });
  }
});

// GET /api/leads/stats - dashboard summary
router.get('/stats', async (req, res) => {
  try {
    const [total, byStatus, today, thisWeek] = await Promise.all([
      Lead.countDocuments(),
      Lead.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
      Lead.countDocuments({ createdAt: { $gte: new Date(new Date().setHours(0, 0, 0, 0)) } }),
      Lead.countDocuments({ createdAt: { $gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) } }),
    ]);
    const statusMap = {};
    byStatus.forEach((s) => { statusMap[s._id] = s.count; });
    res.json({ success: true, total, today, thisWeek, byStatus: statusMap });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Leads are not available right now.' });
  }
});

// POST /api/leads - public enquiry from older screens. A mobile number is
// required, and only the enquiry's own fields are kept: a visitor cannot set a
// stage, a staff member or notes. New screens use /api/storefront/enquiries.
router.post('/', staffCreate, publicLimit, async (req, res) => {
  try {
    const body = req.body || {};
    const e = parseEnquiry({ name: body.name || 'Website visitor', mobile: body.phone || body.mobile, message: body.message });
    e.packageName = String(body.productName || '').slice(0, 80);
    if (mongoose.isValidObjectId(body.productId)) {
      const listing = await Listing.findById(body.productId).select('title').lean();
      if (listing) e.packageName = listing.title.slice(0, 80);
    }
    const { lead, created } = await recordEnquiry(mongoose.connection.db, e);
    res.status(created ? 201 : 200).json({ success: true,
      // Echo what was sent, never what is on file for that number.
      result: { _id: lead._id, name: e.name, phone: e.mobile, productName: e.packageName, status: 'new' } });
  } catch (err) {
    if (err instanceof LeadInputError) return res.status(422).json({ success: false, message: err.message });
    console.error('Lead save failed:', err?.codeName || err?.name || 'Error');
    res.status(503).json({ success: false, message: 'Could not save this. Please try again.' });
  }
});

// PUT /api/leads/:id - update lead (kept for older clients)
router.put('/:id', async (req, res) => {
  try {
    const lead = await Lead.findById(req.params.id);
    if (!lead) return res.status(404).json({ success: false, message: 'Lead not found' });
    const body = req.body || {};
    for (const key of EDITABLE) if (typeof body[key] === 'string') lead[key] = body[key].slice(0, 2000);
    if (body.assignedTo !== undefined) lead.assignedTo = mongoose.isValidObjectId(body.assignedTo) ? body.assignedTo : null;
    if (typeof body.status === 'string' && body.status !== lead.status) {
      const next = stageOf({ status: body.status });
      const text = `${LEAD_STAGES[stageOf(lead)]} to ${LEAD_STAGES[next]}`;
      lead.status = body.status; lead.stage = next;
      if (['converted', 'lost'].includes(next)) lead.openKey = undefined;
      lead.history = [...(lead.history || []), { type: 'stage', text, by: req.user?.username || 'Staff', at: new Date() }].slice(-200);
    }
    await lead.save();
    res.json({ success: true, result: await lead.populate('assignedTo', 'User_name role') });
  } catch (err) {
    res.status(err?.name === 'ValidationError' || err?.name === 'CastError' ? 422 : 503).json({ success: false, message: 'Could not save this lead.' });
  }
});

// DELETE /api/leads/:id
router.delete('/:id', async (req, res) => {
  try {
    const lead = await Lead.findByIdAndDelete(req.params.id);
    if (!lead) return res.status(404).json({ success: false, message: 'Lead not found' });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Leads are not available right now.' });
  }
});

export default router;
