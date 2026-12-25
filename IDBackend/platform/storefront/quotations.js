// Saved estimates and the quotations staff approve from them. The customer
// holds a private link; only the hash of its token is stored.
import { createHash, randomBytes, randomInt, randomUUID } from 'node:crypto';
import { cleanText } from './attributes.js';

export class QuotationError extends Error {}
export class QuotationNotFound extends Error {}
const QUOTES = 'quotations';
const VALID_DAYS = 7;
const hash = (t) => createHash('sha256').update('sk-quotation:' + t).digest('hex');
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export const ensureQuotationIndexes = (db) => Promise.all([
  db.collection(QUOTES).createIndex({ quotationUuid: 1 }, { unique: true }), db.collection(QUOTES).createIndex({ quotationNumber: 1 }, { unique: true }),
  db.collection(QUOTES).createIndex({ tokenHash: 1 }, { unique: true }), db.collection(QUOTES).createIndex({ createdAt: -1 }), db.collection(QUOTES).createIndex({ leadUuid: 1 }, { sparse: true }),
]);
function number(now) {
  const ymd = new Date(now.getTime() + 330 * 60000).toISOString().slice(2, 10).replace(/-/g, '');
  return `Q-${ymd}-${Array.from({ length: 5 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('')}`;
}

/** `estimate` was worked out on the server a moment ago; it is stored as it was. */
export async function saveQuotation(db, { product, estimate, contact = null, weddingDate = '', leadUuid = '', now = new Date() }) {
  const token = randomBytes(18).toString('base64url');
  const row = {
    quotationUuid: randomUUID(), quotationNumber: number(now), tokenHash: hash(token), status: 'estimate', leadUuid,
    product: { productUuid: product.productUuid, name: product.name, code: product.codeLabel || '', url: product.url },
    estimate: { ...estimate, unit: product.kind === 'wedding_card' ? 'card' : 'piece' }, contact, weddingDate, finalPaise: null, approvedAt: null, approvedBy: '', approvalNote: '',
    history: [{ text: 'Estimate made on the website', by: 'Customer', at: now }], createdAt: now, updatedAt: now, validUntil: new Date(now.getTime() + VALID_DAYS * 864e5),
  };
  await db.collection(QUOTES).insertOne(row);
  return { row, token };
}
export async function byToken(db, token) {
  const row = /^[A-Za-z0-9_-]{24}$/.test(token || '') ? await db.collection(QUOTES).findOne({ tokenHash: hash(token) }) : null;
  if (!row) throw new QuotationNotFound('This quotation was not found.');
  return row;
}
const find = async (db, id) => {
  const row = /^[0-9a-f-]{36}$/.test(id || '') ? await db.collection(QUOTES).findOne({ quotationUuid: id }) : null;
  if (!row) throw new QuotationNotFound('Quotation not found.');
  return row;
};
export const quotationView = (q) => ({
  id: q.quotationUuid, number: q.quotationNumber, status: q.status, product: q.product, qty: q.estimate.qty, estimatePaise: q.estimate.totalPaise, lines: q.estimate.lines, toQuote: q.estimate.toQuote || [],
  finalPaise: q.finalPaise, contact: q.contact, weddingDate: q.weddingDate, approvedBy: q.approvedBy, approvedAt: q.approvedAt, note: q.approvalNote, createdAt: q.createdAt, validUntil: q.validUntil,
  history: [...(q.history || [])].reverse(),
});
export async function listQuotations(db, { search = '', status = '', page = 1 }) {
  const rx = search && { $regex: cleanText(search, 60).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
  const filter = { ...(status === 'estimate' || status === 'approved' ? { status } : {}), ...(rx ? { $or: [{ quotationNumber: rx }, { 'contact.name': rx }, { 'contact.mobile': rx }, { 'product.code': rx }] } : {}) };
  const size = 30, at = Math.max(1, Number(page) || 1);
  const [rows, total] = await Promise.all([db.collection(QUOTES).find(filter).sort({ createdAt: -1 }).skip((at - 1) * size).limit(size).toArray(), db.collection(QUOTES).countDocuments(filter)]);
  return { quotations: rows.map(quotationView), total, page: at, pages: Math.max(1, Math.ceil(total / size)) };
}
/** Staff set the final amount. The website's estimate stays on record beside it. */
export async function approveQuotation(db, id, { finalPaise, note, validDays = VALID_DAYS }, { actor, now = new Date() }) {
  const row = await find(db, id), amount = Number(finalPaise), days = Number(validDays);
  if (!Number.isSafeInteger(amount) || amount < 100 || amount > 1e12) throw new QuotationError('Enter the final amount.');
  if (!Number.isInteger(days) || days < 1 || days > 90) throw new QuotationError('Choose how many days the price is valid, up to 90.');
  await db.collection(QUOTES).updateOne({ quotationUuid: row.quotationUuid }, {
    $set: { status: 'approved', finalPaise: amount, approvalNote: cleanText(note, 500), approvedAt: now, approvedBy: actor, validUntil: new Date(now.getTime() + days * 864e5), updatedAt: now },
    $push: { history: { $each: [{ text: `Final amount set to ₹${(amount / 100).toLocaleString('en-IN')}`, by: actor, at: now }], $slice: -100 } },
  });
  return quotationView(await find(db, id));
}
/** A fresh link for staff to send; the customer's earlier link keeps working only if none is made. */
export async function renewLink(db, id) {
  const row = await find(db, id), token = randomBytes(18).toString('base64url');
  await db.collection(QUOTES).updateOne({ quotationUuid: row.quotationUuid }, { $set: { tokenHash: hash(token), updatedAt: new Date() } });
  return token;
}
