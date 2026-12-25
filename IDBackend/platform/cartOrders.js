// Staff view of the orders customers confirm from the website cart
// (cart_orders, written by platform/shopCart.js).
//
// `status` belongs to the cart ("confirmed"). The studio's own progress is kept
// apart in `stage` / `stageHistory`, so nothing that reads `status` changes.

export const CART_STAGES = Object.freeze(['new', 'designing', 'proof_sent', 'printing', 'ready', 'delivered', 'cancelled']);
export const PAGE_SIZE = 20;
const ORDERS = 'cart_orders';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_TIME = { maxTimeMS: 5000 };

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
    customer: order.customer ? { name: order.customer.name || '', mobile: order.customer.mobile || '' } : null,
    lines: (order.lines || []).map((line) => ({
      title: line.title, qty: line.options?.qty ?? null,
      pages: line.print?.pages?.length || (line.print ? 1 : 0), photos: line.photos?.length || 0,
    })),
    ...(finance ? { estimate: order.estimate || 0, needsQuote: Boolean(order.needsQuote) } : {}),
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
export async function readCartOrder(db, { orderUuid, finance, catalog }) {
  const order = await findOrder(db, orderUuid);
  // Orders placed before product photos were kept on the line use today's photos.
  let current = new Map();
  if (order.lines.some((line) => line.print && !line.images)) current = (await catalog().catch(() => null))?.byUuid ?? current;
  return {
    ...summary(order, { finance }),
    canCancel: finance, notes: order.notes || '',
    history: (order.stageHistory || []).map(({ stage, note, by, at }) => ({ stage, note, by, at })),
    lines: order.lines.map((line) => {
      const product = current.get(line.productUuid);
      return {
        cartItemUuid: line.cartItemUuid, title: line.title, kind: line.kind || product?.kind || '',
        options: line.options || {}, addons: line.addons || [], print: line.print || null, photos: line.photos || [],
        images: line.images || product?.images || [],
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
  const at = new Date();
  const { matchedCount } = await db.collection(ORDERS).updateOne(
    { orderUuid: order.orderUuid, stage: stageFilter(from) },
    { $set: { stage, stageUpdatedAt: at }, $push: { stageHistory: { $each: [{ stage, note, by: String(actor || 'Staff').slice(0, 150), at }], $slice: -200 } } },
  );
  if (!matchedCount) throw new CartOrderConflict('Someone else has just changed this order. It has been reloaded.');
}
