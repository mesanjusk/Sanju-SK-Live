// Price check: finds MIS prices that look as if they were entered in another
// unit (per 100 instead of per card, for example) and keeps the approval trail.
//
// This module never changes a price by itself and never writes to MIS. It
// reports, and an administrator decides:
//   confirmed   the MIS price is right; show it
//   corrected   use the approved price on the website until MIS is fixed
// A decision belongs to the exact MIS price it was made for (`fingerprint`).
// As soon as MIS changes, the decision lapses and the item is checked again.

import { createHash } from 'node:crypto';
import { calculateWeddingQuote } from '../../utils/misPricing/weddingCardPricing.js';

const FAR = 10;          // times above or below the typical price
const PER_100 = 20;      // at least this far above before "per 100" is considered
const MIN_GROUP = 8;     // fewer comparable prices than this proves nothing
const inr = (n) => '₹' + Number(n).toLocaleString('en-IN', { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 });
const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
const median = (list) => {
  const s = [...list].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** The MIS fields a displayed price depends on, for one product of the internal catalogue. */
export function sourcePrice(product) {
  const src = product._source || {};
  if (src.variant) {
    const v = src.variant;
    return { kind: 'wedding_card', price: Number(v.originalPrice) || 0, markup: Number(v.markupPercent ?? 10), discount: Number(v.discountPercent ?? 0), unit: 'per card' };
  }
  if (src.card) {
    const c = src.card;
    const slabs = (c.slabs || []).map((s) => ({ min: Number(s.minQty) || 0, max: Number(s.maxQty) || 0, rate: Number(s.ratePerPiece) || 0, flat: Number(s.flatPrice) || 0 }));
    if (c.pricingType === 'per_sqft') return { kind: 'rate_card', price: Number(c.ratePerSqft) || 0, unit: 'per sq ft', slabs: [] };
    if (c.pricingType === 'slab') return { kind: 'rate_card', price: product.startingPrice || 0, unit: 'per piece, by quantity', slabs };
    return { kind: 'rate_card', price: Number(c.ratePerPiece) || 0, unit: 'per piece', slabs: [] };
  }
  if (src.table) return { kind: 'price_table', price: product.startingPrice || 0, unit: { sqft: 'per sq ft', pack: 'per pack', piece: 'per piece' }[src.table.mode], slabs: [] };
  return { kind: 'on_request', price: null, unit: '', slabs: [] };
}

export const priceFingerprint = (product) => createHash('sha256').update(JSON.stringify(sourcePrice(product))).digest('hex').slice(0, 20);

function conversionText(source, display) {
  if (source.price === null) return 'No price in MIS, so the website says “Ask for price”.';
  if (source.kind !== 'wedding_card') return `Shown as entered in MIS (${source.unit}).`;
  const parts = [`${inr(source.price)} + ${source.markup}% markup`];
  if (source.discount) parts.push(`− ${source.discount}% discount`);
  return `${parts.join(' ')} = ${display == null ? 'no price' : inr(display)} per card.`;
}

/** Website price of a wedding card if its MIS price were `price`. Uses the MIS formula. */
export function weddingDisplayPrice(variant, price) {
  const q = calculateWeddingQuote({ ...variant, originalPrice: price }, 100);
  return q.error ? null : q.discountedUnitPrice;
}

/**
 * One row per priced product: what MIS says, what the website shows, how it
 * got there, and what looks wrong. `suggested` is only ever a suggestion.
 */
export function inspectPrices(products) {
  const wedding = products.filter((p) => p.kind === 'wedding_card').map((p) => ({ p, s: sourcePrice(p) }));
  const priced = wedding.filter((x) => x.s.price > 0);
  const groups = new Map();
  for (const x of priced) groups.set(x.p.brand, [...(groups.get(x.p.brand) || []), x.s.price]);
  const all = priced.map((x) => x.s.price);
  const compare = new Map([...groups].map(([brand, list]) => [brand, list.length >= MIN_GROUP ? list : all]));
  const byCode = new Map(priced.map((x) => [`${x.p.brand}:${x.p.code}`, x]));

  return products.map((p) => {
    const source = sourcePrice(p), display = p.startingPrice ?? null;
    const row = {
      productUuid: p.productUuid, code: p.code ? `${p.brand} ${p.code}` : (p.details?.sku || ''), title: p.title, kind: p.kind,
      sourcePrice: source.price, sourceUnit: source.unit, displayPrice: display,
      displayUnit: p.kind === 'wedding_card' ? 'per card' : source.unit, conversion: conversionText(source, display),
      issue: '', reason: '', suggestedSource: null, suggestedDisplay: null, fingerprint: priceFingerprint(p),
    };
    if (p.priceOnRequest && source.price === null) return { ...row, issue: 'missing', reason: 'MIS has no price for this item.' };
    if (!(source.price > 0)) return { ...row, issue: 'missing', reason: 'The MIS price is zero or empty.' };
    if (p.kind === 'wedding_card') {
      const list = compare.get(p.brand) || [];
      if (list.length < MIN_GROUP) return row;
      const typical = median(list), normal = list.filter((n) => n < typical * PER_100);
      const as100 = round2(source.price / 100);
      if (source.price >= typical * PER_100 && as100 >= Math.min(...normal) * 0.5 && as100 <= Math.max(...normal) * 1.5) {
        const twin = [Number(p.code) + 1, Number(p.code) - 1].map((c) => byCode.get(`${p.brand}:${c}`)).find((x) => x && x.s.price < typical * PER_100);
        const shown = weddingDisplayPrice(p._source.variant, as100);
        return {
          ...row, issue: 'per_100', suggestedSource: as100, suggestedDisplay: shown,
          reason: `${Math.round(source.price / typical)} times the usual price of ${inr(typical)}. Looks like a price for 100 cards; that would be ${inr(as100)} per card`
            + (twin ? `, close to ${twin.p.title} at ${inr(twin.s.price)}.` : '.'),
        };
      }
      if (source.price >= typical * FAR) return { ...row, issue: 'high', reason: `${Math.round(source.price / typical)} times the usual price of ${inr(typical)}.` };
      if (source.price <= typical / FAR) return { ...row, issue: 'low', reason: `Far below the usual price of ${inr(typical)}.` };
      return row;
    }
    const slabs = source.slabs?.filter((s) => s.rate > 0) || [];
    const rising = slabs.find((s, i) => i && s.min > slabs[i - 1].min && s.rate > slabs[i - 1].rate);
    if (rising) return { ...row, issue: 'slab_order', reason: `The rate goes up to ${inr(rising.rate)} from ${rising.min} pieces. Larger quantities usually cost less each.` };
    return row;
  });
}

/** Where a row stands: what staff see and whether customers may see the price. */
export function reviewState(row, review) {
  const current = review && review.fingerprint === row.fingerprint ? review : null;
  if (current?.decision === 'confirmed') return 'confirmed';
  if (current?.decision === 'corrected') return 'corrected';
  if (current?.decision === 'proposed') return 'proposed';
  if (['per_100', 'high', 'low', 'slab_order'].includes(row.issue)) return 'waiting';
  if (review?.decision === 'corrected' || review?.decision === 'proposed') return 'fixed_in_mis';
  return 'ok';
}
export const REVIEW_LABELS = Object.freeze({
  ok: 'No issue found', waiting: 'Waiting for approval', proposed: 'Correction proposed', confirmed: 'Price confirmed',
  corrected: 'Correction approved', fixed_in_mis: 'Changed in MIS since the last review',
});

/**
 * Catalogue products with approved corrections applied and, when the policy
 * says so, unconfirmed suspicious prices replaced by "Ask for price". Returns
 * new product objects; MIS data is never edited.
 */
export function applyPriceDecisions(products, rows, reviews, { hold }) {
  return products.map((p, i) => {
    const state = reviewState(rows[i], reviews.get(p.productUuid));
    if (state === 'corrected' && p._source?.variant) {
      const variant = { ...p._source.variant, originalPrice: reviews.get(p.productUuid).correctedSource };
      const startingPrice = weddingDisplayPrice(variant, variant.originalPrice);
      return { ...p, startingPrice, priceState: state, _source: { ...p._source, variant } };
    }
    // Zero in MIS means "not entered yet", never "free".
    if (!p.priceOnRequest && !(p.startingPrice > 0)) return { ...p, priceState: state, priceOnRequest: true, startingPrice: null };
    if (hold && ['waiting', 'proposed'].includes(state)) return { ...p, priceState: state, priceHeld: true, priceOnRequest: true, startingPrice: null };
    return { ...p, priceState: state };
  });
}

/**
 * Every product of the catalogue with its price checked and decided. Prices
 * belong to MIS items, so staff decide once for an item and all its designs.
 */
export function checkCatalogue(catalogue, reviews, { hold }) {
  const items = catalogue.filter((p) => !p.baseUuid), rows = inspectPrices(items);
  const checked = new Map(applyPriceDecisions(items, rows, reviews, { hold }).map((p) => [p.productUuid, p]));
  const products = catalogue.map((p) => {
    if (!p.baseUuid) return checked.get(p.productUuid);
    const { startingPrice, priceState, priceHeld, priceOnRequest, _source } = checked.get(p.baseUuid);
    return { ...p, startingPrice, priceState, _source, ...(priceHeld ? { priceHeld } : {}), ...(priceOnRequest ? { priceOnRequest } : {}) };
  });
  return { items, rows, products };
}

const csvCell = (v) => {
  const s = String(v ?? '');
  // A leading = + - @ would run as a formula in Excel.
  const safe = /^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s) ? "'" + s : s;
  return /[",\n]/.test(safe) ? '"' + safe.replace(/"/g, '""') + '"' : safe;
};
export const toCsv = (header, rows) => '\ufeff' + [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';

export function priceReportCsv(rows) {
  return toCsv(['Product code', 'Product', 'MIS price', 'MIS unit', 'Website price', 'Website unit', 'How the website price is worked out', 'Possible problem', 'Suggested MIS price', 'Suggested website price', 'Status', 'Decided by', 'Note'],
    rows.map((r) => [r.code, r.title, r.sourcePrice, r.sourceUnit, r.displayPrice, r.displayUnit, r.conversion, r.reason, r.suggestedSource, r.suggestedDisplay, REVIEW_LABELS[r.state], r.review?.by || '', r.review?.note || '']));
}
