// Website enquiries as leads. One open lead per mobile number: asking again
// adds to it instead of making a second one. Every change is kept in history.
//
// Uses the existing `leads` collection. The older `status` field is still
// written, so screens and exports that read it keep working.

import { randomUUID } from 'node:crypto';
import { normalizeMobile } from '../shopCart.js';
import { cleanText } from './attributes.js';

export class LeadInputError extends Error {}
export class LeadConflict extends Error {}
export class LeadNotFound extends Error {}

export const LEAD_STAGES = Object.freeze({
  new: 'New enquiry', contacted: 'Contacted', interested: 'Interested', sample_requested: 'Sample requested', quotation_sent: 'Quotation sent',
  follow_up: 'Follow-up', design_in_progress: 'Design in progress', approval_pending: 'Approval pending', order_confirmed: 'Order confirmed', converted: 'Converted', lost: 'Lost',
});
const CLOSED = new Set(['converted', 'lost']);
const FROM_STATUS = { new: 'new', contacted: 'contacted', qualified: 'interested', closed: 'converted', lost: 'lost' };
const TO_STATUS = { new: 'new', contacted: 'contacted', converted: 'closed', lost: 'lost' };
export const stageOf = (lead) => (Object.hasOwn(LEAD_STAGES, lead?.stage) ? lead.stage : FROM_STATUS[lead?.status] || 'new');
export const statusFor = (stage) => TO_STATUS[stage] || 'qualified';
export const isOpenStage = (stage) => !CLOSED.has(stage);
const LEADS = 'leads';

export async function ensureLeadIndexes(db) {
  await Promise.all([
    db.collection(LEADS).createIndex({ openKey: 1 }, { unique: true, partialFilterExpression: { openKey: { $type: 'string' } } }),
    db.collection(LEADS).createIndex({ stage: 1, updatedAt: -1 }),
    db.collection(LEADS).createIndex({ followUpAt: 1 }, { sparse: true }),
    db.collection(LEADS).createIndex({ attempts: 1 }, { sparse: true }),
  ]);
}

const day = (value, label) => {
  const v = cleanText(value, 10);
  if (!v) return '';
  if (!/^\d{4}-\d\d-\d\d$/.test(v) || Number.isNaN(Date.parse(v))) throw new LeadInputError(`${label} is not a valid date.`);
  return v;
};
const count = (value, max) => { const n = Number(value); return Number.isSafeInteger(n) && n > 0 && n <= max ? n : null; };
const campaign = (value) => { const v = cleanText(value, 64); return /@|\d{8,}/.test(v) ? '' : v.replace(/[^\p{L}\p{N} _.\-/]/gu, ''); };

/** Where the visit came from. Anything that looks like contact details is dropped. */
export const cleanAttribution = (a = {}) => ({
  source: campaign(a?.source) || 'direct', medium: campaign(a?.medium) || 'none', campaign: campaign(a?.campaign), landing: /^\/[\w/-]*$/.test(a?.landing || '') ? a.landing.slice(0, 120) : '/',
});

/** A customer's enquiry form. A name and a mobile number we can call are required. */
export function parseEnquiry(input = {}) {
  const name = cleanText(input.name, 80), mobile = normalizeMobile(input.mobile);
  if (name.length < 2) throw new LeadInputError('Enter your name.');
  if (!mobile) throw new LeadInputError('Enter a valid 10-digit mobile number so we can reply.');
  return {
    name, mobile, city: cleanText(input.city, 60), weddingDate: day(input.weddingDate, 'Wedding date'), deliveryDate: day(input.deliveryDate, 'Required date'),
    quantity: count(input.quantity, 1000000), budget: cleanText(input.budget, 40), message: cleanText(input.message, 1000),
    kind: ['enquiry', 'quotation', 'sample', 'package', 'shortlist'].includes(input.kind) ? input.kind : 'enquiry',
    productIds: (Array.isArray(input.products) ? input.products : []).map(String).filter((x) => /^[0-9a-f-]{36}$/.test(x)).slice(0, 30),
    packageName: cleanText(input.packageName, 80), choices: (Array.isArray(input.choices) ? input.choices : []).map((c) => cleanText(c, 80)).filter(Boolean).slice(0, 30),
    consent: input.followUpConsent === true,
    attribution: cleanAttribution(input.attribution),
    attemptId: /^[A-Za-z0-9_-]{16,64}$/.test(input.attemptId || '') ? input.attemptId : '',
  };
}

const KIND_NOTE = { enquiry: 'Enquired', quotation: 'Asked for a quotation', sample: 'Asked for a sample', package: 'Asked about a package', shortlist: 'Asked for prices of a shortlist', cart: 'Sent a cart request', whatsapp: 'Messaged on WhatsApp' };

/**
 * Save an enquiry. Returns { lead, created, replayed }.
 * `products` are already resolved from the catalogue, never from the browser.
 */
export async function recordEnquiry(db, e, { products = [], estimatePaise = null, reference = '', now = new Date(), source = 'web' } = {}) {
  const col = db.collection(LEADS);
  if (e.attemptId) {
    const same = await col.findOne({ attempts: e.attemptId });
    if (same) return { lead: same, created: false, replayed: true };
  }
  const lines = products.map((p) => ({ productUuid: p.productUuid, title: p.name, code: p.codeLabel || '', url: p.url || '' }));
  const note = [KIND_NOTE[e.kind] || 'Enquired', e.packageName && `“${e.packageName}”`, lines.length && 'about ' + lines.map((l) => l.code || l.title).join(', '),
    e.quantity && `for ${e.quantity.toLocaleString('en-IN')} pieces`, reference && `(${reference})`].filter(Boolean).join(' ');
  const event = { eventUuid: randomUUID(), type: e.kind || 'enquiry', text: note, detail: [e.message, ...(e.choices || [])].filter(Boolean).join('\n').slice(0, 2000), estimatePaise, by: 'Customer', at: now };
  const fresh = Object.fromEntries(Object.entries({
    city: e.city, weddingDate: e.weddingDate, deliveryDate: e.deliveryDate, quantity: e.quantity, budget: e.budget, estimatePaise,
    productName: lines[0]?.title || e.packageName, message: e.message || note,
  }).filter(([, v]) => v !== '' && v !== null && v !== undefined));
  const update = {
    $set: { ...fresh, updatedAt: now, lastEnquiryAt: now, ...(e.consent ? { consent: { followUp: true, at: now, wording: 'You may also send me reminders about this enquiry on WhatsApp.' } } : {}) },
    $setOnInsert: {
      leadUuid: randomUUID(), phone: e.phone || '91' + e.mobile, ...(e.name ? { name: e.name } : {}), source, stage: e.kind === 'sample' ? 'sample_requested' : 'new', status: e.kind === 'sample' ? 'qualified' : 'new',
      notes: '', assignedTo: null, attribution: e.attribution || {}, createdAt: now, ...(e.consent ? {} : { consent: { followUp: false, at: now } }),
    },
    $push: { history: { $each: [event], $slice: -200 }, ...(e.attemptId ? { attempts: { $each: [e.attemptId], $slice: -20 } } : {}) },
    $inc: { enquiryCount: 1 },
    ...(lines.length ? { $addToSet: { products: { $each: lines } } } : {}),
  };
  // Two requests at once: the unique openKey lets only one insert; the other retries as an update.
  for (let tries = 0; ; tries += 1) {
    try {
      const lead = await col.findOneAndUpdate({ openKey: e.mobile }, update, { upsert: true, returnDocument: 'after', includeResultMetadata: false });
      return { lead, created: lead.enquiryCount === 1, replayed: false };
    } catch (error) {
      if (error?.code !== 11000 || tries > 2) throw error;
    }
  }
}

/** A first message on WhatsApp. The sender's number is the contact. */
export const recordWhatsappLead = (db, { from, name, text, productName }) => {
  const phone = String(from).replace(/\D/g, '').slice(0, 15), mobile = normalizeMobile(phone) || phone;
  return recordEnquiry(db, { kind: 'whatsapp', mobile, phone, name: cleanText(name, 80), message: cleanText(text, 1000), packageName: cleanText(productName, 80), attribution: { source: 'whatsapp', medium: 'chat', campaign: '', landing: '' } }, { source: 'whatsapp' });
};

const UUID = /^[0-9a-f-]{36}$/i, HEX = /^[0-9a-f]{24}$/i;
const leadId = (id, newId) => { if (UUID.test(id)) return { leadUuid: id }; if (HEX.test(id)) return { _id: newId(id) }; throw new LeadNotFound('Lead not found.'); };
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const stageFilter = (stage) => ({ $or: [{ stage }, { stage: { $exists: false }, status: { $in: Object.keys(FROM_STATUS).filter((s) => FROM_STATUS[s] === stage) } }] });

export const leadView = (l) => ({
  id: l.leadUuid || String(l._id), dbId: String(l._id), name: l.name || '', phone: l.phone || '', city: l.city || '', stage: stageOf(l), source: l.source || 'whatsapp', attribution: l.attribution || {},
  weddingDate: l.weddingDate || '', deliveryDate: l.deliveryDate || '', quantity: l.quantity ?? null, budget: l.budget || '', estimatePaise: l.estimatePaise ?? null,
  products: l.products || [], productName: l.productName || '', message: l.message || '', notes: l.notes || '', assignedTo: l.assignedTo ? String(l.assignedTo) : '',
  followUpAt: l.followUpAt || null, consent: Boolean(l.consent?.followUp), enquiryCount: l.enquiryCount || 1, createdAt: l.createdAt, updatedAt: l.updatedAt,
  history: [...(l.history || [])].reverse().map(({ type, text, detail, by, at, estimatePaise }) => ({ type, text, detail: detail || '', by, at, estimatePaise: estimatePaise ?? null })),
});

export async function listLeads(db, { stage, search, assignedTo, due, page = 1, newId, now = new Date() }) {
  const and = [];
  const text = cleanText(search, 80);
  if (text) {
    const digits = text.replace(/\D/g, ''), rx = { $regex: escape(text), $options: 'i' };
    and.push({ $or: [...(digits.length >= 4 ? [{ phone: { $regex: digits.slice(-10) } }] : []), { name: rx }, { city: rx }, { productName: rx }, { 'products.code': rx }] });
  }
  if (assignedTo === 'none') and.push({ assignedTo: null }); else if (HEX.test(assignedTo || '')) and.push({ assignedTo: newId(assignedTo) });
  if (due) and.push({ followUpAt: { $lte: new Date(now.getTime() + 864e5) } }, { stage: { $nin: [...CLOSED] } });
  const base = and.length ? { $and: and } : {};
  const filter = Object.hasOwn(LEAD_STAGES, stage) ? { $and: [...and, stageFilter(stage)] } : base;
  const size = 30, at = Math.min(500, Math.max(1, Number(page) || 1));
  const [rows, groups, total, dueCount] = await Promise.all([
    db.collection(LEADS).find(filter, { maxTimeMS: 6000 }).sort(due ? { followUpAt: 1 } : { updatedAt: -1 }).skip((at - 1) * size).limit(size).toArray(),
    db.collection(LEADS).aggregate([{ $match: base }, { $group: { _id: { stage: '$stage', status: '$status' }, n: { $sum: 1 } } }], { maxTimeMS: 6000 }).toArray(),
    db.collection(LEADS).countDocuments(filter, { maxTimeMS: 6000 }),
    db.collection(LEADS).countDocuments({ followUpAt: { $lte: now }, stage: { $nin: [...CLOSED] } }, { maxTimeMS: 6000 }),
  ]);
  const counts = Object.fromEntries(Object.keys(LEAD_STAGES).map((k) => [k, 0]));
  for (const g of groups) counts[stageOf(g._id)] += g.n;
  return { leads: rows.map(leadView), counts, total, page: at, pages: Math.max(1, Math.ceil(total / size)), dueCount };
}

/** Staff change: stage, person, reminder, details or a note. `from` is the stage the screen showed. */
export async function updateLead(db, id, input, { actor, newId, staffName, now = new Date() }) {
  const lead = await db.collection(LEADS).findOne(leadId(String(id), newId));
  if (!lead) throw new LeadNotFound('Lead not found.');
  const before = stageOf(lead), set = { updatedAt: now }, unset = {}, events = [];
  const say = (type, text, detail = '') => events.push({ eventUuid: randomUUID(), type, text, detail, by: cleanText(actor, 150) || 'Staff', at: now });
  if (input.from !== undefined && input.from !== before) throw new LeadConflict('Someone else has just changed this lead. It has been reloaded.');
  const mobile = normalizeMobile(lead.phone);
  if (input.stage !== undefined && input.stage !== before) {
    if (!Object.hasOwn(LEAD_STAGES, input.stage)) throw new LeadInputError('Choose a stage.');
    Object.assign(set, { stage: input.stage, status: statusFor(input.stage) });
    if (CLOSED.has(input.stage)) { unset.openKey = ''; unset.followUpAt = ''; set.closedAt = now; } else if (CLOSED.has(before) && mobile) set.openKey = mobile;
    say('stage', `${LEAD_STAGES[before]} to ${LEAD_STAGES[input.stage]}`);
  }
  if (input.assignedTo !== undefined) {
    if (input.assignedTo && !HEX.test(input.assignedTo)) throw new LeadInputError('Choose a team member.');
    const name = input.assignedTo ? await staffName(input.assignedTo) : '';
    if (input.assignedTo && !name) throw new LeadInputError('Choose a team member who still has an account.');
    if (String(lead.assignedTo || '') !== String(input.assignedTo || '')) { set.assignedTo = input.assignedTo ? newId(input.assignedTo) : null; say('assigned', name ? `Given to ${name}` : 'No longer assigned'); }
  }
  if (input.followUpAt !== undefined) {
    if (!input.followUpAt) { unset.followUpAt = ''; if (lead.followUpAt) say('reminder', 'Reminder removed'); } else {
      const at = new Date(input.followUpAt);
      if (Number.isNaN(at.getTime())) throw new LeadInputError('Choose a date and time for the reminder.');
      set.followUpAt = at; delete unset.followUpAt;
      say('reminder', 'Reminder set', at.toISOString());
    }
  }
  for (const [key, max] of [['name', 80], ['city', 60], ['budget', 40]]) if (typeof input[key] === 'string' && cleanText(input[key], max) !== (lead[key] || '')) set[key] = cleanText(input[key], max);
  if (input.weddingDate !== undefined) set.weddingDate = day(input.weddingDate, 'Wedding date');
  if (input.quantity !== undefined) set.quantity = input.quantity ? count(input.quantity, 1000000) : null;
  const note = cleanText(input.note, 1000);
  if (note) { say('note', 'Note', note); set.notes = note; }
  if (Object.keys(set).length === 1 && !Object.keys(unset).length) throw new LeadInputError('Nothing to save.');
  const update = { $set: set, ...(Object.keys(unset).length ? { $unset: unset } : {}), ...(events.length ? { $push: { history: { $each: events, $slice: -200 } } } : {}) };
  // The stage in the filter stops two people overwriting each other.
  const guard = lead.stage === undefined ? { stage: { $exists: false } } : { stage: lead.stage };
  try {
    const { matchedCount } = await db.collection(LEADS).updateOne({ _id: lead._id, ...guard }, update);
    if (!matchedCount) throw new LeadConflict('Someone else has just changed this lead. It has been reloaded.');
  } catch (error) {
    if (error?.code === 11000) throw new LeadConflict('This customer already has another open lead. Use that one.');
    throw error;
  }
  return leadView(await db.collection(LEADS).findOne({ _id: lead._id }));
}

export async function createManualLead(db, input, { actor }) {
  const e = parseEnquiry({ ...input, kind: 'enquiry' });
  const { lead, created } = await recordEnquiry(db, e, { source: 'manual' });
  if (!created) throw new LeadConflict('This customer already has an open lead. It has been updated with the new details.');
  await db.collection(LEADS).updateOne({ _id: lead._id }, { $push: { history: { type: 'note', text: 'Added by hand', by: cleanText(actor, 150), at: new Date() } } });
  return leadView(await db.collection(LEADS).findOne({ _id: lead._id }));
}
