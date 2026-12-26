// What a request from the website cart really is, step by step. Sending a cart
// is a request for a price, not an order; the words shown to the customer and
// to staff come from here so the two can never be mixed up again.
//
//   enquiry → quotation_sent → quotation_approved → order_confirmed → payment_received → in_production
//
// `stage` (platform/cartOrders.js) stays the studio's own progress. Requests
// saved before this field existed count as enquiries.

import { createHmac, timingSafeEqual } from 'node:crypto';
import { designLabel } from '../itemDesigns.js';
import { cleanText } from './attributes.js';

export const JOURNEY = Object.freeze({
  enquiry: { label: 'Enquiry received', customer: 'We have your request and will confirm the price.' },
  quotation_requested: { label: 'Quotation requested', customer: 'We are preparing your final price.' },
  quotation_sent: { label: 'Quotation sent', customer: 'Your final price is ready. Please check and approve it.' },
  quotation_approved: { label: 'Quotation approved', customer: 'You approved the price. We will confirm the order.' },
  order_confirmed: { label: 'Order confirmed', customer: 'Your order is confirmed.' },
  payment_received: { label: 'Payment received', customer: 'We have received your payment.' },
  in_production: { label: 'In production', customer: 'Your order is being made.' },
});
export const JOURNEY_KEYS = Object.keys(JOURNEY);
export const journeyOf = (order) => (Object.hasOwn(JOURNEY, order?.journey) ? order.journey : 'enquiry');
export const isConfirmed = (order) => JOURNEY_KEYS.indexOf(journeyOf(order)) >= JOURNEY_KEYS.indexOf('order_confirmed');

/** The studio's stages and what MIS calls them, so staff see one vocabulary. */
export const MIS_STAGE = Object.freeze({
  new: 'new_design', old_design: 'old_design', designing: 'new_design', proof_sent: 'approval', ready_for_print: 'ready_to_print', printing: 'print',
  post_print: 'fitting', fitting: 'bind_packing', ready: 'ready', delivered: 'delivered', hold: 'hold', cancelled: 'cancelled',
});
/** The website order workflow the MIS inbox already understands. */
export const WORKFLOW = Object.freeze({
  new: 'new_order', old_design: 'design_in_progress', designing: 'design_in_progress', proof_sent: 'awaiting_approval', ready_for_print: 'ready_for_print', printing: 'in_print',
  post_print: 'post_print', fitting: 'post_print', ready: 'ready', delivered: 'delivered', hold: 'on_hold', cancelled: 'cancelled',
});

// ---- the customer's private link --------------------------------------------------
// Derived from the order's random ID and the server secret, so it can be shown
// again without storing it, and cannot be worked out from an order number.
const secretOf = (env) => { if (!env.JWT_SECRET) throw new Error('JWT_SECRET is required for order links'); return env.JWT_SECRET; };
export const orderToken = (orderUuid, env = process.env) => createHmac('sha256', secretOf(env)).update('sk-order-link:v1:' + orderUuid).digest('base64url').slice(0, 32);
export function tokenMatches(orderUuid, token, env = process.env) {
  const good = Buffer.from(orderToken(orderUuid, env)), given = Buffer.from(String(token ?? ''));
  return good.length === given.length && timingSafeEqual(good, given);
}

const maskMobile = (m) => (m ? m.slice(0, 2) + '******' + m.slice(-2) : '');
/** What the holder of the link may see. No notes, staff names or full mobile number. */
export function orderForCustomer(order) {
  const journey = journeyOf(order), paid = (order.payments || []).reduce((n, p) => n + p.paise, 0);
  return {
    orderNumber: order.orderNumber, createdAt: order.createdAt, journey, label: JOURNEY[journey].label, message: order.stage === 'cancelled' ? 'This request was cancelled.' : JOURNEY[journey].customer,
    stage: order.stage || 'new', cancelled: order.stage === 'cancelled', name: order.customer?.name || '', mobile: maskMobile(order.customer?.mobile),
    lines: (order.lines || []).map((l) => ({ title: l.title, qty: l.options?.qty ?? null, extras: l.addons || [], estimate: l.priceOnRequest ? null : l.estimate, hasDesign: Boolean(l.print), image: l.design?.image || l.images?.[0] || '', design: designLabel(l.design), website: Boolean(l.website) })),
    free: (order.lines || []).length > 0 && order.lines.every((l) => l.website && l.estimate === 0),
    estimatePaise: Math.round((order.estimate || 0) * 100), needsQuote: Boolean(order.needsQuote),
    finalPaise: order.finalPaise ?? null, advancePaise: order.advancePaise ?? null, paidPaise: paid, balancePaise: order.finalPaise != null ? Math.max(0, order.finalPaise - paid) : null,
    delivery: order.delivery || null, promisedOn: order.promisedOn || '',
    approvals: (order.approvals || []).map(({ kind, decision, at, note }) => ({ kind, decision, at, note })),
    proof: order.proof?.url ? { url: order.proof.url, version: order.proof.version, sentAt: order.proof.sentAt, decision: order.proof.decision || '' } : null,
    canApproveQuote: journey === 'quotation_sent' && order.stage !== 'cancelled',
    canApproveProof: Boolean(order.proof?.url && !order.proof.decision && order.stage !== 'cancelled'),
  };
}

export class JourneyError extends Error {}
export class JourneyConflict extends Error {}

/** The customer's answer to a quotation or a proof. Each answer is kept. */
export async function customerDecision(db, order, { kind, decision, note, seen }, now = new Date()) {
  if (!['quotation', 'proof'].includes(kind) || !['approved', 'changes'].includes(decision)) throw new JourneyError('Choose approve or ask for changes.');
  const text = cleanText(note, 800);
  if (decision === 'changes' && text.length < 3) throw new JourneyError('Tell us what to change.');
  const shown = orderForCustomer(order);
  if (kind === 'quotation' ? !shown.canApproveQuote : !shown.canApproveProof) throw new JourneyConflict('This has already been answered, or was changed. Reload the page.');
  // `seen` is what was on the customer's screen: approve that price or proof, not a newer one.
  if (kind === 'quotation' && Number(seen) !== order.finalPaise) throw new JourneyConflict('The price has changed. Reload the page to see it.');
  if (kind === 'proof' && Number(seen) !== order.proof.version) throw new JourneyConflict('There is a newer proof. Reload the page to see it.');
  const entry = { kind, decision, note: text, at: now, ...(kind === 'quotation' ? { paise: order.finalPaise } : { version: order.proof.version }) };
  const filter = { orderUuid: order.orderUuid, ...(kind === 'quotation' ? { journey: 'quotation_sent', finalPaise: order.finalPaise } : { 'proof.version': order.proof.version, 'proof.decision': null }) };
  const set = { updatedAt: now, ...(kind === 'quotation' ? { journey: decision === 'approved' ? 'quotation_approved' : 'quotation_requested' } : { 'proof.decision': decision, 'proof.decidedAt': now,
    // Approved artwork goes to print only when the price is agreed too.
    stage: decision === 'changes' ? 'designing' : isConfirmed(order) ? 'ready_for_print' : 'proof_sent' }) };
  const { matchedCount } = await db.collection('cart_orders').updateOne(filter, {
    $set: set, $push: { approvals: { $each: [entry], $slice: -50 }, stageHistory: { $each: [{ stage: set.stage || order.stage || 'new', note: `Customer ${decision === 'approved' ? 'approved' : 'asked for changes to'} the ${kind}${text ? ': ' + text : ''}`, by: 'Customer', at: now, ...(kind === 'quotation' ? { money: true } : {}) }], $slice: -200 } },
  });
  if (!matchedCount) throw new JourneyConflict('This was changed a moment ago. Reload the page.');
}

const paise = (value, label, { min = 100 } = {}) => {
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < min || n > 1e12) throw new JourneyError(`Enter ${label}.`);
  return n;
};

/** Staff steps on the money side. Needs order finance access. */
export async function staffJourney(db, order, input, { actor, cloudImage, now = new Date() }) {
  const at = journeyOf(order), set = { updatedAt: now }, push = {};
  // Notes about money are marked, so production staff are never shown an amount.
  const money = ['quote', 'approve', 'payment'].includes(input?.action);
  let note;
  switch (input?.action) {
    case 'quote':
      set.finalPaise = paise(input.finalPaise, 'the final amount');
      set.advancePaise = input.advancePaise ? paise(input.advancePaise, 'the advance') : null;
      if (set.advancePaise > set.finalPaise) throw new JourneyError('The advance cannot be more than the final amount.');
      if (isConfirmed(order)) throw new JourneyError('This order is already confirmed. Cancel it or make a new one to change the price.');
      set.journey = 'quotation_sent'; note = 'Final price set to ₹' + (set.finalPaise / 100).toLocaleString('en-IN');
      break;
    case 'approve': // told us by phone or at the counter
      if (at !== 'quotation_sent') throw new JourneyError('Set the final price first.');
      set.journey = 'quotation_approved'; note = 'Customer approved the price (recorded by staff)';
      push.approvals = { $each: [{ kind: 'quotation', decision: 'approved', note: cleanText(input.note, 300), at: now, paise: order.finalPaise, by: actor }], $slice: -50 };
      break;
    case 'confirm':
      if (order.finalPaise == null) throw new JourneyError('Set the final price before confirming the order.');
      if (at !== 'quotation_approved') throw new JourneyError('The customer has not approved the price yet.');
      if (!order.customer?.mobile) throw new JourneyError('Add the customer’s mobile number before confirming.');
      set.journey = 'order_confirmed'; set.confirmedAt = now; note = 'Order confirmed';
      break;
    case 'payment': {
      if (!isConfirmed(order)) throw new JourneyError('Confirm the order before recording a payment.');
      const amount = paise(input.paise, 'the amount received'), paidSoFar = (order.payments || []).reduce((n, p) => n + p.paise, 0);
      if (paidSoFar + amount > order.finalPaise) throw new JourneyError('This is more than the balance.');
      const method = ['cash', 'upi', 'bank', 'card', 'other'].includes(input.method) ? input.method : 'other';
      push.payments = { $each: [{ paise: amount, method, reference: cleanText(input.reference, 60), by: actor, at: now }], $slice: -50 };
      if (at === 'order_confirmed') set.journey = 'payment_received';
      note = `Received ₹${(amount / 100).toLocaleString('en-IN')} by ${method}`;
      break;
    }
    case 'produce':
      if (!isConfirmed(order)) throw new JourneyError('Only a confirmed order can go to production.');
      set.journey = 'in_production'; note = 'Sent to production';
      break;
    case 'promise':
      if (input.promisedOn && !/^\d{4}-\d\d-\d\d$/.test(input.promisedOn)) throw new JourneyError('Choose a date.');
      set.promisedOn = input.promisedOn || ''; note = input.promisedOn ? 'Promised for ' + input.promisedOn : 'Promised date removed';
      break;
    case 'proof': {
      const url = cloudImage(input.url);
      if (!url) throw new JourneyError('Choose the proof from the media library.');
      set.proof = { url, version: (order.proof?.version || 0) + 1, sentAt: now, by: actor, decision: null }; set.stage = 'proof_sent'; note = `Proof ${set.proof.version} sent`;
      break;
    }
    default: throw new JourneyError('Choose a step.');
  }
  push.stageHistory = { $each: [{ stage: set.stage || order.stage || 'new', note: note + (input.note && input.action !== 'approve' ? ': ' + cleanText(input.note, 300) : ''), by: actor, at: now, ...(money ? { money: true } : {}) }], $slice: -200 };
  // Matching `updatedAt` stops a double click recording one payment twice.
  const { matchedCount } = await db.collection('cart_orders').updateOne({ orderUuid: order.orderUuid, journey: order.journey ?? { $exists: false }, updatedAt: order.updatedAt }, { $set: set, $push: push });
  if (!matchedCount) throw new JourneyConflict('Someone else has just changed this order. It has been reloaded.');
}

/** A cart order or a lead in the shape the signed MIS website-order inbox accepts. */
export function forMisInbox(order) {
  const lines = order.lines || [], first = lines[0];
  const qty = Math.min(100000, Math.max(1, lines.reduce((n, l) => n + (Number(l.options?.qty) || 0), 0) || 1));
  return {
    _id: order._id, title: (lines.length > 1 ? `${first.title} and ${lines.length - 1} more` : first?.title ? first.title + (first.design ? ` - ${designLabel(first.design)}` : '') : 'Website enquiry').slice(0, 200), quantity: qty,
    customer: { name: order.customer?.name || '', phone: order.customer?.mobile || '', address: order.delivery?.address || '', instructions: [order.orderNumber, ...lines.map((l) => `${l.title}${l.design ? ` - ${designLabel(l.design)}` : ''} x ${l.options?.qty}`)].join('; ').slice(0, 500) },
    customization: { artworkNotes: cleanText(order.notes, 500) }, workflowStatus: WORKFLOW[order.stage] || 'new_order',
    status: ({ quotation_sent: 'quoted', quotation_approved: 'quoted', payment_received: 'paid' })[journeyOf(order)] || (isConfirmed(order) ? 'pending_payment' : 'pending_quote'),
    artworkStatus: order.proof?.decision === 'approved' ? 'approved' : order.proof?.url ? 'awaiting_approval' : 'not_submitted',
    amountPaise: Math.min(100000000, order.finalPaise ?? Math.round((order.estimate || 0) * 100)), createdAt: order.createdAt, updatedAt: order.updatedAt,
    history: (order.stageHistory || []).map((h) => ({ event: 'stage', createdAt: h.at })),
  };
}
