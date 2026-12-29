// Staff view of the orders customers confirm from the website cart
// (cart_orders, written by platform/shopCart.js).
//
// `status` belongs to the cart ("confirmed"). The studio's own progress is kept
// apart in `stage` / `stageHistory`, so nothing that reads `status` changes.
//
// Each order is also a normal MIS order. Staff work in MIS: it writes the stage
// here. This screen stays for what MIS has no place for: the customer's artwork
// and print file, proofs, the price link and publishing wedding websites.

import { JOURNEY, MIS_STAGE, finalPaiseOf, isConfirmed, journeyOf } from './storefront/journey.js';
import { isFree, orderLink } from './shopCart.js';
import { websiteForStaff } from './websites.js';
import { designLabel } from './itemDesigns.js';

// Same steps as the MIS production board (storefront/journey.js MIS_STAGE).
export const CART_STAGES = Object.freeze(['new', 'old_design', 'designing', 'proof_sent', 'ready_for_print', 'printing', 'post_print', 'fitting', 'ready', 'delivered', 'hold', 'cancelled']);
export const PAGE_SIZE = 20;
// Work that may only start once the customer has agreed to a price.
const PRODUCTION = new Set(['ready_for_print', 'printing', 'post_print', 'fitting', 'ready', 'delivered']);
const ORDERS = 'cart_orders';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_TIME = { maxTimeMS: 5000 };

export { findOrder as findCartOrder };
export class CartOrderInputError extends Error {}
export class CartOrderNotFound extends Error {}
export class CartOrderConflict extends Error {}

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// An order without a stage was never touched by staff.
const stageFilter = (stage) => (stage === 'new' ? { $in: ['new', null] } : stage);
const stageOf = (order) => (CART_STAGES.includes(order.stage) ? order.stage : 'new');

/** One search box: a mobile number, an order number or part of a name. */
export function searchFilter(value) {
  const text = typeof value === 'string' ? value.trim().slice(0, 80) : '';
  if (!text) return {};
  if (/^SK-/i.test(text)) return { orderNumber: { $regex: '^' + escape(text.toUpperCase()) } };
  const digits = text.replace(/[\s()+-]/g, '');
  if (/^\d{4,}$/.test(digits)) {
    return { 'customer.mobile': { $regex: escape(digits.length > 10 ? digits.slice(-10) : digits) } };
  }
  return { 'customer.name': { $regex: escape(text), $options: 'i' } };
}

function summary(order, { finance }) {
  return {
    orderUuid: order.orderUuid, orderNumber: order.orderNumber, createdAt: order.createdAt, stage: stageOf(order),
    misOrder: order.mis?.orderNumber ?? null, journey: journeyOf(order), journeyLabel: JOURNEY[journeyOf(order)].label, needsLegacyCheck: !order.journey,
    customer: order.customer ? { name: order.customer.name || '', mobile: order.customer.mobile || '' } : null,
    lines: (order.lines || []).map((line) => ({
      title: line.title, qty: line.options?.qty ?? null, design: designLabel(line.design),
      pages: line.print?.pages?.length || (line.print ? 1 : 0), photos: line.photos?.length || 0,
    })),
    ...(finance ? { estimate: order.estimate || 0, needsQuote: Boolean(order.needsQuote), free: isFree(order.lines) } : {}),
  };
}

/** Newest first, a page at a time. `newId(hex)` builds the driver's ObjectId. */
export async function listCartOrders(db, { stage, search, before, finance, newId }) {
  if (stage && !CART_STAGES.includes(stage)) throw new CartOrderInputError('Unknown stage.');
  if (before && !/^[0-9a-f]{24}$/i.test(before)) throw new CartOrderInputError('Reload the list and try again.');
  const found = searchFilter(search);
  const filter = { ...found, ...(stage ? { stage: stageFilter(stage) } : {}), ...(before ? { _id: { $lt: newId(before) } } : {}) };
  const orders = db.collection(ORDERS);
  const [rows, groups] = await Promise.all([
    orders.find(filter, { ...MAX_TIME, projection: { 'lines.print.layout': 0, 'lines.print.fields': 0 } }).sort({ _id: -1 }).limit(PAGE_SIZE + 1).toArray(),
    // Counts follow the search, so each stage tab says what it will show.
    orders.aggregate([{ $match: found }, { $group: { _id: '$stage', count: { $sum: 1 } } }], MAX_TIME).toArray(),
  ]);
  const counts = Object.fromEntries(CART_STAGES.map((s) => [s, 0]));
  for (const row of groups) counts[CART_STAGES.includes(row._id) ? row._id : 'new'] += row.count;
  const page = rows.slice(0, PAGE_SIZE);
  return { orders: page.map((o) => summary(o, { finance })), counts, nextBefore: rows.length > PAGE_SIZE ? String(page.at(-1)._id) : null };
}

const findOrder = async (db, orderUuid) => {
  const order = UUID.test(orderUuid ?? '') ? await db.collection(ORDERS).findOne({ orderUuid }) : null;
  if (!order) throw new CartOrderNotFound('Order not found.');
  return order;
};

/** Everything needed to prepare the artwork. Browser and retry keys are never included. */
export async function readCartOrder(db, { orderUuid, finance, catalog, newId }) {
  const order = await findOrder(db, orderUuid);
  // Orders placed before product photos were kept on the line use today's photos.
  let current = new Map();
  const sites = new Map(await Promise.all(order.lines.filter((l) => l.website).map(async (l) => [l.website.invitationId, await websiteForStaff(db, l.website.invitationId, { newId })])));
  if (order.lines.some((line) => line.print && !line.images)) current = (await catalog().catch(() => null))?.byUuid ?? current;
  return {
    ...summary(order, { finance }),
    canCancel: finance, notes: order.notes || '', delivery: order.delivery || null, weddingDate: order.weddingDate || '', neededBy: order.neededBy || '', promisedOn: order.promisedOn || '',
    misStage: MIS_STAGE[stageOf(order)], approvals: (order.approvals || []).filter((a) => finance || a.kind !== 'quotation'), proof: order.proof || null,
    ...(finance ? { finalPaise: finalPaiseOf(order), misAmount: order.mis?.amount ?? null, advancePaise: order.advancePaise ?? null, payments: order.payments || [], link: orderLink(order) } : {}),
    history: (order.stageHistory || []).filter((h) => finance || !h.money).map(({ stage, note, by, at }) => ({ stage, note, by, at })),
    lines: order.lines.map((line) => {
      const product = current.get(line.productUuid);
      return {
        cartItemUuid: line.cartItemUuid, title: line.title, kind: line.kind || product?.kind || '',
        options: line.options || {}, addons: line.addons || [], print: line.print || null, photos: line.photos || [],
        images: line.images || product?.images || [], ...(line.design ? { design: { label: designLabel(line.design), image: line.design.image, photo: line.design.photo } } : {}), ...(line.website ? { website: sites.get(line.website.invitationId) } : {}),
        ...(finance ? { estimate: line.estimate ?? null, priceOnRequest: Boolean(line.priceOnRequest) } : {}),
      };
    }),
  };
}

/** Move an order to another stage and/or add a note. `from` is the stage the screen showed. */
export async function updateCartOrder(db, { orderUuid, input, finance, actor }) {
  const stage = input?.stage, from = input?.from;
  const note = typeof input?.note === 'string' ? input.note.replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, '').trim().slice(0, 500) : '';
  if (!CART_STAGES.includes(stage) || !CART_STAGES.includes(from)) throw new CartOrderInputError('Choose a stage.');
  if (stage === from && !note) throw new CartOrderInputError('Choose another stage or write a note.');
  if (stage !== from && [stage, from].includes('cancelled') && !finance) throw new CartOrderInputError('Only a manager can cancel or reopen an order.');
  const order = await findOrder(db, orderUuid);
  if (stageOf(order) !== from) throw new CartOrderConflict('Someone else has just changed this order. It has been reloaded.');
  if (stage !== from && order.mis?.orderNumber) throw new CartOrderInputError(`This is MIS order ${order.mis.orderNumber}. Change its progress in MIS; it shows here within a minute.`);
  // Requests made before prices were tracked here (no `journey`) can still move freely.
  if (PRODUCTION.has(stage) && stage !== from && order.journey && !isConfirmed(order)) throw new CartOrderInputError('Open this order in “Price approval” first: set the final price and confirm the order.');
  const at = new Date();
  const { matchedCount } = await db.collection(ORDERS).updateOne(
    { orderUuid: order.orderUuid, stage: stageFilter(from) },
    { $set: { stage, stageUpdatedAt: at }, $push: { stageHistory: { $each: [{ stage, note, by: String(actor || 'Staff').slice(0, 150), at }], $slice: -200 } } },
  );
  if (!matchedCount) throw new CartOrderConflict('Someone else has just changed this order. It has been reloaded.');
}

/** Publishing finishes an order that is only websites. Other orders, and those in MIS, keep their stage. */
export async function recordWebsiteStep(db, order, { action, site, actor }, at = new Date()) {
  const only = !order.mis?.orderNumber && order.lines.every((l) => l.website), stage = only && action === 'publish' ? 'delivered' : only && action === 'pause' ? 'designing' : stageOf(order);
  const note = action === 'publish' ? `Website published: ${site.url}` : 'Website paused. Guests cannot open it.';
  await db.collection(ORDERS).updateOne({ orderUuid: order.orderUuid }, { $set: { stage, stageUpdatedAt: at, updatedAt: at }, $push: { stageHistory: { $each: [{ stage, note, by: actor, at }], $slice: -200 } } });
}
