// One order path for every product category (cards, calendars, Wedding PDFs,
// E-Invites, signage...). The order and its exact design snapshot are saved
// before the customer is sent to WhatsApp, so WhatsApp is never the only record.

import { createHash, randomInt, randomUUID } from 'node:crypto';
import { priceForQuantity } from '../utils/commerce.js';
import { cleanCustomer, cleanInput, makeTrackingToken } from '../utils/orderLifecycle.js';
import { Conflict, NotFound, lockForOrder, unlockForOrder } from './designStore.js';

export class OrderInputError extends Error {}

const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0/O/1/I/L
export function newOrderNumber(now = new Date()) {
  const ymd = now.toISOString().slice(2, 10).replace(/-/g, '');
  let tail = '';
  for (let i = 0; i < 5; i++) tail += ALPHABET[randomInt(ALPHABET.length)];
  return 'SK-' + ymd + '-' + tail;
}

/** Server-side unit price: product-master variant slab if set, else listing pricing. */
export function priceOrder(listing, { variantCode, quantity }) {
  const q = Number(quantity);
  if (!Number.isSafeInteger(q) || q < 1 || q > 100000) throw new OrderInputError('Select a valid quantity.');
  const variants = listing.productMaster?.variants ?? [];
  if (variantCode) {
    const variant = variants.find(v => v.code === variantCode && v.active !== false);
    if (!variant) throw new OrderInputError('Choose an available option.');
    const slab = (variant.pricing ?? []).filter(t => q >= t.minQty && (t.maxQty == null || q <= t.maxQty))
      .sort((a, b) => b.minQty - a.minQty)[0];
    if (!slab) throw new OrderInputError('This quantity needs a manual quotation.');
    return { quantity: q, unitPrice: slab.unitPricePaise / 100, amountPaise: slab.unitPricePaise * q, variant };
  }
  try {
    return priceForQuantity(listing, q);
  } catch (error) {
    throw new OrderInputError(error.message);
  }
}

/** Retry key scoped to the browser so two customers can never collide. */
export function idempotencyKey(guest, clientKey) {
  if (typeof clientKey !== 'string' || !/^[A-Za-z0-9_-]{16,64}$/.test(clientKey)) {
    throw new OrderInputError('Missing order attempt id. Refresh and try again.');
  }
  return createHash('sha256').update('sk-order:v1:' + guest + ':' + clientKey).digest('hex');
}

/**
 * deps: {
 *   db,                                   // Mongo Db for designs/events
 *   findProduct(productUuid) -> listing    // published, active, with productMaster
 *   findByIdempotency(key) -> order|null
 *   insertOrder(doc) -> saved order        // Mongoose model create
 * }
 */
export async function createPlatformOrder(deps, { guest, input }) {
  if (!guest) throw new OrderInputError('A browser session is required.');
  const body = input ?? {};
  const key = idempotencyKey(guest, body.attemptId);
  const replay = await deps.findByIdempotency(key);
  if (replay) return { order: replay, replayed: true };

  const listing = await deps.findProduct(body.productUuid);
  if (!listing || listing.active === false || listing.published === false) throw new NotFound('This product is not available.');
  const kind = listing.productMaster?.kind ?? 'physical';
  const price = priceOrder(listing, { variantCode: body.variantCode ? String(body.variantCode) : '', quantity: body.quantity });
  let customer;
  try {
    customer = cleanCustomer(body.customer, kind !== 'digital' && body.deliveryMethod === 'courier');
  } catch (error) {
    throw new OrderInputError(error.message);
  }
  const deliveryMethod = kind === 'digital' ? 'digital' : (['pickup', 'courier', 'whatsapp'].includes(body.deliveryMethod) ? body.deliveryMethod : 'pickup');

  const orderUuid = randomUUID();
  let snapshot = null;
  if (body.designUuid) {
    snapshot = await lockForOrder(deps.db, { designUuid: body.designUuid, guest, orderUuid, productUuid: listing.productUuid });
  }
  const tracking = makeTrackingToken();
  const now = new Date();
  const doc = {
    orderUuid,
    orderNumber: newOrderNumber(now),
    idempotencyKey: key,
    productUuid: listing.productUuid,
    listing: listing._id,
    title: listing.title,
    productKind: kind,
    variantCode: price.variant?.code ?? '',
    quantity: price.quantity,
    unitPrice: price.unitPrice,
    basePaise: price.amountPaise,
    amountPaise: price.amountPaise,
    customer,
    customization: { size: cleanInput(price.variant?.size ?? listing.size, 80), material: cleanInput(price.variant?.material ?? listing.material, 80), deadline: cleanInput(body.deadline, 50), artworkNotes: cleanInput(body.notes, 500) },
    deliveryMethod,
    ...(snapshot ? {
      templateUuid: snapshot.templateUuid ?? undefined,
      designUuid: snapshot.designUuid,
      designRevisionUuid: snapshot.revisionUuid,
      designDocumentHash: snapshot.documentHash,
      approvalSource: 'template',
      artworkStatus: 'awaiting_approval',
    } : {}),
    status: 'pending_quote',
    workflowStatus: 'new_order',
    trackingTokenHash: tracking.hash,
    history: [{ event: 'order_created', note: 'Placed from the website', by: 'customer', public: true, createdAt: now }],
  };
  let order;
  try {
    order = await deps.insertOrder(doc);
  } catch (error) {
    if (snapshot) await unlockForOrder(deps.db, { designUuid: snapshot.designUuid, orderUuid }).catch(() => {});
    if (error?.code === 11000) {
      const existing = await deps.findByIdempotency(key);
      if (existing) return { order: existing, replayed: true };
      throw new Conflict('Please try again.');
    }
    throw error;
  }
  await deps.db.collection('order_events').insertOne({
    eventUuid: randomUUID(), orderUuid, type: 'created', actor: 'customer',
    data: { productUuid: listing.productUuid, designRevisionUuid: snapshot?.revisionUuid ?? null, amountPaise: price.amountPaise },
    createdAt: now,
  });
  return { order, trackingToken: tracking.token, replayed: false };
}

/** Message the customer sends on WhatsApp; the order already exists. */
export function whatsappOrderText(order) {
  return [
    'Hello SK Digital, I placed order ' + order.orderNumber + '.',
    'Product: ' + order.title,
    'Quantity: ' + order.quantity,
    'Amount: ₹' + (order.amountPaise / 100).toFixed(2),
  ].join('\n');
}
