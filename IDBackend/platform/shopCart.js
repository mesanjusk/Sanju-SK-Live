// Website cart for live MIS products, identified by browser until the
// customer registers.
//
// Identity
//   - Every browser gets the existing guest token (POST /api/platform/guest-session,
//     header X-SK-Guest). Only its SHA-256 (guestKey) is stored: that is the
//     "browser ID" that separates one visitor's cart from another's.
//   - When the customer registers with a mobile number, a website customer
//     (customerUuid) is found or created and everything this browser has
//     (cart lines and confirmed orders) is stamped with that customerUuid.
//     The browser ID stays on every record, so nothing is moved or lost.
//   - Until mobile numbers are verified by OTP, a browser only ever sees its
//     own records. Typing someone else's number links your items to them for
//     the studio's follow-up but never shows you their cart or orders.
//
// Storage: website collections only (web_cart_items, web_cart_orders,
// web_customers, web_customer_browsers while sharing the MIS database). MIS
// collections are never written. Prices are always recomputed on the server
// from the MIS rate cards; the browser never sends a price.

import { randomUUID } from 'node:crypto';
import { addonLabels } from '../utils/misCatalog.js';
import { newOrderNumber } from './orders.js';
import { JOURNEY, finalPaiseOf, journeyOf, orderToken } from './storefront/journey.js';
import { WEBSITE_KIND, WebsiteError, claimDraft, markOrdered, websiteSummaries } from './websites.js';
import { DesignChoiceError, designLabel, lineImages, lineTitle, pickDesign, publicDesign } from './itemDesigns.js';
import { CUSTOMER_PHOTO_MAX_BYTES, CUSTOMER_PHOTO_TYPES, customerUploadRecord } from './customerAssets.js';

export const CART_ITEMS = 'cart_items';
export const CART_ORDERS = 'cart_orders';
export const CUSTOMERS = 'customers';
export const CUSTOMER_BROWSERS = 'customer_browsers';

const ASSETS = 'assets';

export const MAX_CART_LINES = 40;
export const MAX_BOXES = 40;
export const MAX_PAGES = 6;
export const MAX_PHOTOS_PER_LINE = 20;
const SIZE_UNITS = ['ft', 'in', 'cm', 'mm'];
const WEDDING_SERVICES = ['card', 'design', 'printing', 'packing', 'nameLabel'];
const PRINT_FIELD = /^[a-zA-Z][a-zA-Z0-9]{0,29}$/;

export class CartInputError extends Error {}
export class CartNotFound extends Error {}

const clean = (value, max) => String(value ?? '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim().slice(0, max);
export const isCartUuid = (v) => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(v);

/** Indian mobile number as 10 digits, or null. Accepts +91 / 0 prefixes and spaces. */
export function normalizeMobile(value) {
  let digits = String(value ?? '').replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  return /^[6-9][0-9]{9}$/.test(digits) ? digits : null;
}

export const maskMobile = (mobile) => (mobile ? mobile.slice(0, 2) + '******' + mobile.slice(-2) : '');

/** Options the price depends on, cleaned. Unknown keys are dropped. */
export function cleanOptions(product, input = {}) {
  if (product.kind === WEBSITE_KIND) return { qty: 1 };
  const qty = Number(input.qty);
  if (!Number.isSafeInteger(qty) || qty < 1 || qty > 1000000) throw new CartInputError('Enter a quantity from 1 to 10,00,000.');
  const out = { qty };
  if (product.pricing?.pricingType === 'per_sqft') {
    const width = Number(input.width), height = Number(input.height);
    const sizeUnit = SIZE_UNITS.includes(input.sizeUnit) ? input.sizeUnit : 'ft';
    if (!(width > 0 && width <= 100000 && height > 0 && height <= 100000)) throw new CartInputError('Enter the width and height.');
    Object.assign(out, { width, height, sizeUnit });
  }
  if (product.kind === 'price_table') {
    // Options from the item's MIS price list (size, GSM, paper…); only its keys are kept.
    const raw = input.choices && typeof input.choices === 'object' && !Array.isArray(input.choices) ? input.choices : {};
    const choices = {};
    for (const o of product.pricing?.options || []) {
      const v = clean(raw[o.key], 60);
      if (v) choices[o.key] = v;
    }
    out.choices = choices;
    if (product.pricing?.mode === 'sqft') {
      const width = Number(input.width), height = Number(input.height);
      if (!(width > 0 && width <= 100000 && height > 0 && height <= 100000)) throw new CartInputError('Enter the width and height.');
      Object.assign(out, { width, height, sizeUnit: product.pricing.sizeUnit || 'ft' });
    }
  }
  if (product.kind === 'wedding_card') {
    const selected = Array.isArray(input.selected) ? [...new Set(input.selected.filter((s) => WEDDING_SERVICES.includes(s)))] : ['card'];
    out.selected = selected.length ? selected : ['card'];
  }
  // Add-on options (printing sides, lamination, frame…): keep only picks that
  // exist on this product. The price engine checks the rest.
  const productOptions = product.options || [];
  if (productOptions.length && input.addons && typeof input.addons === 'object' && !Array.isArray(input.addons)) {
    const addons = {};
    for (const option of productOptions) {
      const raw = input.addons[option.optionUuid];
      const wanted = (Array.isArray(raw) ? raw : raw == null ? [] : [raw]).map(String);
      const valid = [...new Set(wanted.filter((id) => option.choices.some((c) => c.choiceUuid === id)))];
      if (valid.length) addons[option.optionUuid] = option.selection === 'many' ? valid : valid.slice(0, 1);
    }
    if (Object.keys(addons).length) out.addons = addons;
  }
  // Extras and delivery from Admin → Prices and extras. Only their names are
  // kept; the estimate looks up the current rates.
  const id = (v) => (/^[a-z0-9-]{1,80}$/.test(String(v ?? '')) ? String(v) : '');
  const extras = Array.isArray(input.extras) ? [...new Set(input.extras.map(id).filter(Boolean))].slice(0, 40) : [];
  if (extras.length) out.extras = extras;
  if (id(input.delivery)) out.delivery = id(input.delivery);
  return out;
}

const num = (value, min, max, fallback) => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n * 100) / 100)) : fallback;
};
const HEX = /^#[0-9a-f]{6}$/i;

const TEXT_EFFECTS = ['shadow', 'lift', 'hollow', 'glow', 'highlight'];
const SHAPE_NAME = /^[a-z][a-z0-9]{0,19}$/;
const hex = (value) => (HEX.test(value ?? '') ? value.toLowerCase() : '');

// Settings every kind of box may carry. Only non-default values are stored.
function commonBox(box) {
  const out = { k: box.k, x: num(box.x, -50, 150, 50), y: num(box.y, -50, 150, 50), w: num(box.w, box.t ? 1 : 5, 200, box.t ? 30 : 80), rot: num(box.rot, -180, 180, 0) };
  const opacity = num(box.op, 5, 100, 100), page = num(box.p, 0, MAX_PAGES - 1, 0) | 0;
  if (opacity !== 100) out.op = opacity;
  if (page) out.p = page;
  if (box.lock === true) out.lock = true;
  return out;
}

function textBox(box) {
  const out = {
    ...commonBox(box), size: num(box.size, 1, 40, 5), font: clean(box.font, 40), color: hex(box.color),
    bold: box.bold === true, italic: box.italic === true,
    align: ['left', 'center', 'right'].includes(box.align) ? box.align : 'center',
  };
  if (box.u === true) out.u = true;
  if (box.caps === true) out.caps = true;
  const spacing = num(box.ls, -10, 100, 0), leading = num(box.lh, 0.7, 3, 1.25);
  if (spacing) out.ls = spacing;
  if (leading !== 1.25) out.lh = leading;
  if (TEXT_EFFECTS.includes(box.fx)) {
    out.fx = box.fx;
    if (hex(box.fxc)) out.fxc = hex(box.fxc);
  }
  return out;
}

function mediaBox(box) {
  const out = { ...commonBox(box), t: box.t, h: num(box.h, 0.2, 300, 30) };
  const border = num(box.bw, 0, 10, 0), radius = num(box.rad, 0, 50, 0);
  if (border) { out.bw = border; out.bc = hex(box.bc) || '#202020'; }
  if (radius) out.rad = radius;
  if (box.t === 'qr') {
    // A location link guests will scan: https only, always square.
    const url = String(box.url ?? '').trim();
    return /^https:\/\/[^\s"'<>]{4,290}$/.test(url) ? { ...commonBox(box), t: 'qr', h: out.w, url } : null;
  }
  if (box.flip === true) out.flip = true;
  if (box.t === 'shape') {
    if (!SHAPE_NAME.test(box.s ?? '')) return null;
    return { ...out, s: box.s, color: hex(box.color) || '#202020' };
  }
  return isCartUuid(box.asset) ? { ...out, asset: box.asset } : null;
}

/**
 * Everything the customer placed on the design, back to front. A box is text
 * (its wording is in `fields` under the same key), a shape, a photo or a location QR.
 * Position is the centre in percent of the page; width, height, text size
 * and border are in percent of the page width; rotation is in degrees.
 * Photos are named by asset ID, never by URL. At most 40 boxes.
 */
export function cleanLayout(input) {
  if (!Array.isArray(input)) return [];
  const seen = new Set();
  const out = [];
  for (const box of input) {
    if (out.length >= MAX_BOXES) break;
    if (!box || typeof box !== 'object' || !PRINT_FIELD.test(box.k ?? '') || seen.has(box.k)) continue;
    const kept = ['shape', 'image', 'qr'].includes(box.t) ? mediaBox(box) : textBox({ ...box, t: undefined });
    if (!kept) continue;
    seen.add(box.k);
    out.push(kept);
  }
  return out;
}

/** Pages: which product photo is behind each one, or a plain colour instead. */
export function cleanPages(input, imageIndex = 0) {
  const pages = (Array.isArray(input) ? input : []).slice(0, MAX_PAGES)
    .map((page) => ({ img: num(page?.img, 0, 20, 0) | 0, bg: hex(page?.bg) }));
  return pages.length ? pages : [{ img: imageIndex, bg: '' }];
}

/** What the customer made in the print studio. */
export function cleanPrint(input) {
  if (input == null) return null;
  if (typeof input !== 'object') throw new CartInputError('Print details are not valid.');
  const fields = {};
  for (const [k, v] of Object.entries(input.fields ?? {}).slice(0, MAX_BOXES)) {
    if (PRINT_FIELD.test(k)) fields[k] = clean(v, 600);
  }
  const pages = cleanPages(input.pages, num(input.imageIndex, 0, 20, 0) | 0);
  return {
    fields,
    language: ['en', 'hi', 'mr'].includes(input.language) ? input.language : 'en',
    font: clean(input.font, 40),
    color: HEX.test(input.color ?? '') ? input.color.toLowerCase() : '',
    notes: clean(input.notes, 1000),
    layout: cleanLayout(input.layout).filter((box) => (box.p || 0) < pages.length),
    pages,
    imageIndex: pages[0].img,
    updatedAt: new Date(),
  };
}

const publicPrint = (print) => (print ? {
  fields: print.fields, language: print.language, font: print.font, color: print.color, notes: print.notes,
  layout: print.layout || [], imageIndex: print.imageIndex || 0,
  pages: print.pages || [{ img: print.imageIndex || 0, bg: '' }],
} : null);

const publicCard = (p) => ({
  productUuid: p.productUuid, title: lineTitle(p), kind: p.kind, slug: p.slug, categoryId: p.categoryId,
  image: p.images?.[0] || '', priceOnRequest: Boolean(p.priceOnRequest), pricingType: p.pricing?.pricingType || '',
  minQty: Number(p.pricing?.minQty) || 1, unit: p.pricing?.unit || '',
  options: (p.options || []).map((o) => ({ ...o, choices: o.choices.map((c) => ({ ...c })) })),
  // Price-list items: what to ask (size, GSM…) when the line is edited.
  ...(p.kind === 'price_table' ? { pricing: { pricingType: 'price_table', mode: p.pricing.mode, sizeUnit: p.pricing.sizeUnit,
    minQty: 1, unit: p.pricing.unit, options: (p.pricing.options || []).map((o) => ({ ...o })) } } : {}),
});

/** Price one line on the server. Never throws; a line that cannot be priced says why. */
export function priceLine(product, options, quote) {
  if (!product) return { available: false, error: 'This product is no longer available.' };
  if (product.kind === WEBSITE_KIND) return { available: true, total: product.startingPrice, gst: 0, lines: [], addons: [] };
  if (product.priceOnRequest) { const addons = addonLabels(product, options.addons); return { available: true, priceOnRequest: true, ...(addons.length ? { addons } : {}) }; }
  const q = quote(product, { productUuid: product.productUuid, ...options, nameLabelQty: options.qty });
  if (q.error) return { available: true, error: q.error };
  // The picked options (8 X 10 in · Artcard · 250…) lead the list shown on the line and in WhatsApp.
  const picked = q.inputs?.summary ? [q.inputs.summary] : [];
  return { available: true, total: q.total, gst: q.gst || 0, lines: q.lines, addons: [...picked, ...(q.inputs?.addons || []).map((a) => a.label)] };
}

const ownerFilter = (guest) => ({ guestKey: guest });
/** The private status page. The key sits after #, so it is never sent to servers or logs. */
export const orderLink = (order) => (process.env.JWT_SECRET ? `/order-status#${order.orderNumber}.${orderToken(order.orderUuid)}` : '');

export async function ensureCartIndexes(db) {
  await Promise.all([
    db.collection(CART_ITEMS).createIndex({ cartItemUuid: 1 }, { unique: true }),
    db.collection(CART_ITEMS).createIndex({ guestKey: 1, status: 1, createdAt: 1 }),
    db.collection(CART_ITEMS).createIndex({ customerUuid: 1, status: 1 }),
    db.collection(ASSETS).createIndex({ cartItemUuid: 1, ownerId: 1 }, { sparse: true }),
    db.collection(CART_ORDERS).createIndex({ orderUuid: 1 }, { unique: true }),
    db.collection(CART_ORDERS).createIndex({ orderNumber: 1 }, { unique: true }),
    db.collection(CART_ORDERS).createIndex({ idempotencyKey: 1 }, { unique: true }),
    db.collection(CART_ORDERS).createIndex({ guestKey: 1, createdAt: -1 }),
    db.collection(CART_ORDERS).createIndex({ customerUuid: 1, createdAt: -1 }),
    db.collection(CUSTOMERS).createIndex({ customerUuid: 1 }, { unique: true }),
    db.collection(CUSTOMERS).createIndex({ mobile: 1 }, { unique: true, partialFilterExpression: { mobile: { $type: 'string' } } }),
    db.collection(CUSTOMER_BROWSERS).createIndex({ guestKey: 1 }, { unique: true }),
    db.collection(CUSTOMER_BROWSERS).createIndex({ customerUuid: 1 }),
  ]);
}

async function customerOf(db, guest) {
  const link = await db.collection(CUSTOMER_BROWSERS).findOne({ guestKey: guest });
  if (!link) return null;
  const customer = await db.collection(CUSTOMERS).findOne({ customerUuid: link.customerUuid });
  return customer ? { customerUuid: customer.customerUuid, name: link.name || '', mobile: customer.mobile, mobileVerified: Boolean(customer.mobileVerified) } : null;
}

export const publicCustomer = (c) => (c ? { name: c.name, mobile: maskMobile(c.mobile), mobileVerified: c.mobileVerified } : null);

/** The browser's cart, priced now, plus its confirmed orders. */
export async function readCart(db, { guest, catalog, quote, cookies, newId }) {
  const [rows, orders, customer, cat] = await Promise.all([
    db.collection(CART_ITEMS).find({ ...ownerFilter(guest), status: 'in_cart' }).sort({ createdAt: 1 }).limit(MAX_CART_LINES).toArray(),
    db.collection(CART_ORDERS).find(ownerFilter(guest)).sort({ createdAt: -1 }).limit(20).toArray(),
    customerOf(db, guest),
    catalog(),
  ]);
  const sites = await websiteSummaries(db, rows.map((r) => r.website?.invitationId), { newId, cookies });
  const items = rows.map((row) => {
    const site = sites.get(row.website?.invitationId), product = lineProduct(cat, row, site);
    return {
      cartItemUuid: row.cartItemUuid,
      product: product ? { ...publicCard(product), ...(row.design ? { image: row.design.image } : {}) } : { productUuid: row.productUuid, title: row.title, image: row.image || '' },
      ...(row.design ? { design: publicDesign(row.design) } : {}),
      options: row.options,
      print: publicPrint(row.print),
      price: priceLine(product, row.options, quote),
      ...(row.website ? { website: { names: site?.names || '', date: site?.date || '', editUrl: site?.editUrl || '' } } : {}),
    };
  });
  const subtotal = items.reduce((sum, i) => sum + (Number(i.price.total) || 0), 0);
  return {
    items,
    subtotal: Math.round(subtotal * 100) / 100,
    needsQuote: items.some((i) => i.price.priceOnRequest || i.price.error),
    customer: publicCustomer(customer),
    orders: orders.map((o) => ({
      orderNumber: o.orderNumber, createdAt: o.createdAt, status: o.status, lineCount: o.lines.length, estimate: o.estimate, free: isFree(o.lines),
      journey: journeyOf(o), label: o.stage === 'cancelled' ? 'Cancelled' : JOURNEY[journeyOf(o)].label, finalPaise: finalPaiseOf(o), link: orderLink(o),
    })),
  };
}

/** A customer may switch to another website design while editing, so the line follows the website. */
function lineProduct(cat, row, site) {
  if (!row.website) return cat.byUuid.get(row.productUuid);
  return cat.products.find((p) => p.website && p.website.themeId === site?.themeId) || (site && cat.byUuid.get(row.productUuid));
}
/** Only wedding websites, and none has a price. */
export const isFree = (lines = []) => lines.length > 0 && lines.every((l) => l.website && l.estimate === 0);

// A new line has no uploaded photos yet.
const withoutPhotos = (print) => print && { ...print, layout: print.layout.filter((box) => box.t !== 'image') };

export async function addItem(db, { guest, catalog, quote, input, cookies, newId }) {
  const product = (await catalog()).byUuid.get(String(input?.productUuid || ''));
  if (!product) throw new CartNotFound('This product is not available.');
  const options = cleanOptions(product, input);
  const price = priceLine(product, options, quote);
  if (price.error) throw new CartInputError(price.error);
  const count = await db.collection(CART_ITEMS).countDocuments({ ...ownerFilter(guest), status: 'in_cart' });
  if (count >= MAX_CART_LINES) throw new CartInputError('Your cart is full. Confirm or remove some items first.');
  const website = product.kind === WEBSITE_KIND ? await claimDraft(db, { invitationId: input.invitationId, cookies, product, newId }).catch((e) => { throw e instanceof WebsiteError ? new CartInputError(e.message) : e; }) : null;
  let design;
  try { design = pickDesign(product, input); } catch (e) { throw e instanceof DesignChoiceError ? new CartInputError(e.message) : e; }
  const customer = await customerOf(db, guest);
  const now = new Date();
  const doc = {
    cartItemUuid: randomUUID(), guestKey: guest, ...(customer ? { customerUuid: customer.customerUuid } : {}),
    productUuid: product.productUuid, itemUuid: product.itemUuid || '', title: lineTitle(product), image: design?.image || product.images?.[0] || '', ...(design ? { design } : {}),
    options, print: website ? null : withoutPhotos(cleanPrint(input.print)), ...(website ? { website } : {}), status: 'in_cart', createdAt: now, updatedAt: now,
  };
  await db.collection(CART_ITEMS).insertOne(doc);
  return { cartItemUuid: doc.cartItemUuid };
}

async function ownLine(db, guest, cartItemUuid) {
  if (!isCartUuid(cartItemUuid)) throw new CartNotFound('Item not found.');
  const row = await db.collection(CART_ITEMS).findOne({ cartItemUuid, ...ownerFilter(guest), status: 'in_cart' });
  if (!row) throw new CartNotFound('Item not found.');
  return row;
}

// ---- customer photos ---------------------------------------------------
// A photo is a private asset owned by this browser and tied to one cart line.
const photoView = (a) => ({ assetUuid: a.assetUuid, url: a.originalUrl, width: a.width, height: a.height, name: a.name || '' });

async function linePhotos(db, guest, cartItemUuid) {
  const rows = await db.collection(ASSETS)
    .find({ cartItemUuid, ownerKind: 'guest', ownerId: guest, status: 'active' }).sort({ createdAt: 1 }).limit(MAX_PHOTOS_PER_LINE).toArray();
  return rows.map(photoView);
}

const usesPhotos = (print) => Boolean(print?.layout?.some((box) => box.t === 'image'));

/** Print details with only the photos this browser uploaded to this line. */
async function ownPrint(db, guest, cartItemUuid, input) {
  const print = cleanPrint(input);
  if (!usesPhotos(print)) return print;
  const own = new Set((await linePhotos(db, guest, cartItemUuid)).map((photo) => photo.assetUuid));
  return { ...print, layout: print.layout.filter((box) => box.t !== 'image' || own.has(box.asset)) };
}

/** Store one photo for a cart line. `upload(buffer)` sends it to the media provider. */
export async function addPhoto(db, { guest, cartItemUuid, file, upload }) {
  const row = await ownLine(db, guest, cartItemUuid);
  if (!CUSTOMER_PHOTO_TYPES.includes(file?.mimetype)) throw new CartInputError('Upload a JPG, PNG or WebP photo.');
  if (!file.buffer?.length || file.buffer.length > CUSTOMER_PHOTO_MAX_BYTES) throw new CartInputError('Photos must be 10 MB or smaller.');
  const count = await db.collection(ASSETS).countDocuments({ cartItemUuid: row.cartItemUuid, ownerKind: 'guest', ownerId: guest, status: 'active' });
  if (count >= MAX_PHOTOS_PER_LINE) throw new CartInputError('This design already has ' + MAX_PHOTOS_PER_LINE + ' photos.');
  const { designUuid: _none, ...record } = customerUploadRecord(await upload(file.buffer), { guest, name: file.originalname });
  await db.collection(ASSETS).insertOne({ ...record, cartItemUuid: row.cartItemUuid });
  return photoView(record);
}

export async function getItem(db, { guest, catalog, quote, cartItemUuid }) {
  const row = await ownLine(db, guest, cartItemUuid);
  const product = (await catalog()).byUuid.get(row.productUuid);
  return {
    cartItemUuid: row.cartItemUuid,
    ...(row.design ? { design: publicDesign(row.design) } : {}),
    product: product ? { ...publicCard(product), images: lineImages(product, row.design) } : { productUuid: row.productUuid, title: row.title, image: row.image, images: row.image ? [row.image] : [] },
    options: row.options,
    print: publicPrint(row.print),
    photos: await linePhotos(db, guest, row.cartItemUuid),
    price: priceLine(product, row.options, quote),
  };
}

export async function updateItem(db, { guest, catalog, quote, cartItemUuid, input }) {
  const row = await ownLine(db, guest, cartItemUuid);
  const product = (await catalog()).byUuid.get(row.productUuid);
  if (!product) throw new CartNotFound('This product is no longer available.');
  const set = { updatedAt: new Date() };
  if (input?.qty !== undefined) {
    set.options = cleanOptions(product, { ...row.options, ...input });
    const price = priceLine(product, set.options, quote);
    if (price.error) throw new CartInputError(price.error);
  }
  if (input?.print !== undefined) set.print = await ownPrint(db, guest, row.cartItemUuid, input.print);
  await db.collection(CART_ITEMS).updateOne({ cartItemUuid: row.cartItemUuid, guestKey: guest }, { $set: set });
  return { cartItemUuid: row.cartItemUuid };
}

/** Removing hides the line from the cart; the record is kept (status removed). */
export async function removeItem(db, { guest, cartItemUuid }) {
  const row = await ownLine(db, guest, cartItemUuid);
  await db.collection(CART_ITEMS).updateOne({ cartItemUuid: row.cartItemUuid, guestKey: guest }, { $set: { status: 'removed', updatedAt: new Date() } });
  return { removed: true };
}

/**
 * Register (or re-register) this browser with a mobile number and attach
 * everything the browser has to that customer. Idempotent.
 */
export async function registerCustomer(db, { guest, input }) {
  const mobile = normalizeMobile(input?.mobile);
  const name = clean(input?.name, 80);
  if (name.length < 2 || !mobile) throw new CartInputError('Enter your name and a valid 10-digit mobile number.');
  const now = new Date();
  await db.collection(CUSTOMERS).updateOne(
    { mobile },
    { $setOnInsert: { customerUuid: randomUUID(), mobile, name, mobileVerified: false, source: 'website', createdAt: now }, $set: { lastSeenAt: now } },
    { upsert: true },
  );
  const customer = await db.collection(CUSTOMERS).findOne({ mobile });
  await db.collection(CUSTOMER_BROWSERS).updateOne(
    { guestKey: guest },
    { $set: { customerUuid: customer.customerUuid, name, linkedAt: now }, $setOnInsert: { firstLinkedAt: now } },
    { upsert: true },
  );
  const stamp = { $set: { customerUuid: customer.customerUuid, customerLinkedAt: now } };
  const [items, orders] = await Promise.all([
    db.collection(CART_ITEMS).updateMany({ guestKey: guest }, stamp),
    db.collection(CART_ORDERS).updateMany({ guestKey: guest }, { $set: { customerUuid: customer.customerUuid, customerLinkedAt: now, 'customer.name': name, 'customer.mobile': mobile } }),
  ]);
  return {
    customer: publicCustomer({ name, mobile, mobileVerified: Boolean(customer.mobileVerified) }),
    linked: { cartItems: items.modifiedCount ?? 0, orders: orders.modifiedCount ?? 0 },
  };
}

const calendarDay = (value) => (/^\d{4}-\d\d-\d\d$/.test(value ?? '') && !Number.isNaN(Date.parse(value)) ? value : '');
/** Pickup or an address. An address is only kept when there is enough of it to use. */
export function cleanDelivery(input) {
  if (input?.method !== 'delivery') return { method: 'pickup', address: '', city: clean(input?.city, 60), pincode: '' };
  const address = clean(input.address, 400), city = clean(input.city, 60), pincode = /^[1-9]\d{5}$/.test(input.pincode ?? '') ? input.pincode : '';
  if (address.length < 8 || city.length < 2 || !pincode) throw new CartInputError('Enter the full address, city and 6-digit PIN code, or choose to collect it.');
  return { method: 'delivery', address, city, pincode };
}

/**
 * Send every line in the cart to the studio as one request for a final price.
 * It is not an order yet: see storefront/journey.js. Prices are recomputed here.
 */
export async function confirmCart(db, { guest, catalog, quote, input, newId }) {
  const attemptId = String(input?.attemptId ?? '');
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(attemptId)) throw new CartInputError('Refresh the page and try again.');
  const idempotencyKey = guest + ':' + attemptId;
  const replay = await db.collection(CART_ORDERS).findOne({ idempotencyKey });
  if (replay) return { order: replay, replayed: true };

  if (input?.mobile || input?.name) await registerCustomer(db, { guest, input });
  const customer = await customerOf(db, guest);
  const delivery = cleanDelivery(input?.delivery);

  const rows = await db.collection(CART_ITEMS).find({ ...ownerFilter(guest), status: 'in_cart' }).sort({ createdAt: 1 }).limit(MAX_CART_LINES).toArray();
  if (!rows.length) throw new CartInputError('Your cart is empty.');
  const cat = await catalog();
  // The studio needs the photos themselves, so their links go on the order line.
  const photos = await Promise.all(rows.map((row) => (usesPhotos(row.print) ? linePhotos(db, guest, row.cartItemUuid) : [])));
  const siteIds = rows.map((row) => row.website?.invitationId).filter(Boolean), sites = await websiteSummaries(db, siteIds, { newId });
  const lines = rows.map((row, i) => {
    const product = lineProduct(cat, row, sites.get(row.website?.invitationId));
    const price = priceLine(product, row.options, quote);
    return {
      cartItemUuid: row.cartItemUuid, productUuid: product?.productUuid || row.productUuid, itemUuid: row.itemUuid || '', title: product ? lineTitle(product) : row.title, ...(product?.kind === 'wedding_card' ? { card: `${product.brand}:${product.code}` } : {}), ...(row.website ? { website: row.website } : {}),
      // The design sits on these product photos; keep them even if the product changes later.
      kind: product?.kind || (row.website ? WEBSITE_KIND : ''), images: (product || row.design ? lineImages(product, row.design) : row.image ? [row.image] : []).slice(0, 21), ...(row.design ? { design: row.design } : {}),
      options: row.options, print: row.print || null, photos: photos[i].filter((photo) => row.print.layout.some((box) => box.asset === photo.assetUuid)),
      addons: price.addons || [],
      estimate: price.total ?? null, priceOnRequest: Boolean(price.priceOnRequest || price.error || !price.available),
    };
  });
  const now = new Date();
  const estimate = Math.round(lines.reduce((s, l) => s + (Number(l.estimate) || 0), 0) * 100) / 100;
  const order = {
    orderUuid: randomUUID(), orderNumber: newOrderNumber(now), idempotencyKey,
    guestKey: guest, ...(customer ? { customerUuid: customer.customerUuid, customer: { name: customer.name, mobile: customer.mobile } } : {}),
    lines, estimate, needsQuote: lines.some((l) => l.priceOnRequest),
    notes: clean(input?.notes, 1000), delivery, weddingDate: calendarDay(input?.weddingDate), neededBy: calendarDay(input?.neededBy),
    // `status` keeps its old value for anything that reads it; `journey` says what this is.
    status: 'confirmed', journey: 'enquiry', stage: 'new', source: 'website_cart', createdAt: now, updatedAt: now,
    // Nothing to price or approve when everything in the order is free.
    ...(isFree(lines) ? { journey: 'order_confirmed', finalPaise: 0, confirmedAt: now } : {}),
  };
  try {
    await db.collection(CART_ORDERS).insertOne(order);
  } catch (error) {
    if (error?.code === 11000) {
      const existing = await db.collection(CART_ORDERS).findOne({ idempotencyKey });
      if (existing) return { order: existing, replayed: true };
    }
    throw error;
  }
  await db.collection(CART_ITEMS).updateMany(
    { cartItemUuid: { $in: rows.map((r) => r.cartItemUuid) }, guestKey: guest, status: 'in_cart' },
    { $set: { status: 'ordered', orderUuid: order.orderUuid, updatedAt: now } },
  );
  if (siteIds.length) await markOrdered(db, siteIds, order, { newId });
  return { order, replayed: false };
}

const rupees = (n) => '₹' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });

/** The WhatsApp message the customer sends after confirming; the order is already saved. */
export function cartWhatsappText(order) {
  const out = ['Hello SK Digital, I confirmed order ' + order.orderNumber + ' on sanjusk.in.'];
  order.lines.forEach((l, i) => {
    const size = l.options.width ? ` (${l.options.width} x ${l.options.height} ${l.options.sizeUnit})` : '';
    const extras = l.addons?.length ? ` [${l.addons.join('; ')}]` : '';
    if (l.kind === WEBSITE_KIND) return void out.push(`${i + 1}. ${l.title}: ${l.estimate ? rupees(l.estimate) : 'free'}`);
    const design = l.design ? `, ${l.design.designUuid ? 'design ' : ''}${designLabel(l.design)}` : '';
    out.push(`${i + 1}. ${l.title}${design}${size}${extras} x ${l.options.qty}` + (l.priceOnRequest ? ' (price to confirm)' : ' ' + rupees(l.estimate)));
  });
  if (order.estimate) out.push('Estimate: ' + rupees(order.estimate) + (order.needsQuote ? ' + items to quote' : ''));
  // Where the customer sees the final price, approves it and follows the work.
  const status = orderLink(order);
  if (status) out.push('Order status: https://www.sanjusk.in' + status);
  return out.join('\n');
}
