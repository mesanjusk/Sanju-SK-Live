// The estimate a customer sees, the cart uses and the PDF prints. MIS works
// out the base price; this adds the extras, discount, delivery and tax staff
// set in Admin. Everything after the MIS total is whole-paise arithmetic, and
// nothing the browser sends is ever used as a price.

import { formatInr, mulDiv, percentOf, toPaise, toRupees } from './money.js';

export const QUICK_QUANTITIES = Object.freeze([100, 200, 300, 500, 750, 1000]);
const today = (now) => new Date(now.getTime() + 330 * 60000).toISOString().slice(0, 10); // India date

/** Extras this product can have, for the browser. Rates are for display only. */
export function extrasFor(product, settings) {
  const wedding = product.kind === 'wedding_card';
  return settings.charges.filter((c) => c.active && (c.appliesTo === 'all' || wedding)).map(({ id, label, type, rate, minQty }) => ({ id, label, type, rate, minQty }));
}

const chargeAmount = (rule, qty, basePaise) => ({
  per_piece: () => rule.rate * qty, per_100: () => mulDiv(rule.rate, qty, 100), flat: () => rule.rate, percent: () => percentOf(basePaise, rule.rate),
}[rule.type]());
const chargeDetail = (rule, qty) => ({
  per_piece: `${qty.toLocaleString('en-IN')} × ${formatInr(rule.rate)}`, per_100: `${formatInr(rule.rate)} per 100`, flat: 'one time', percent: `${rule.rate / 100}% of the base price`,
}[rule.type]);

export function bestDiscount(discounts, { qty, basePaise, now }) {
  const open = discounts.filter((d) => d.active && d.value > 0 && qty >= d.minQty && (!d.validUntil || d.validUntil >= today(now)));
  const worth = (d) => Math.min(basePaise, d.type === 'percent' ? percentOf(basePaise, d.value) : d.value);
  return open.map((d) => ({ id: d.id, label: d.label, paise: worth(d) })).sort((a, b) => b.paise - a.paise)[0] || null;
}

/**
 * @param quote (product, input) => MIS quote ({ lines, subtotal, gst, gstPercent, total } in rupees, or { error })
 * Returns { error } or an estimate in paise.
 */
export function estimate(product, input, { settings, quote, now = new Date() }) {
  const known = new Map(settings.charges.filter((c) => c.active && (c.appliesTo === 'all' || product.kind === 'wedding_card')).map((c) => [c.id, c]));
  const chosen = [...new Set(Array.isArray(input.extras) ? input.extras.map(String) : [])].slice(0, 40);
  if (chosen.some((x) => !known.has(x))) return { error: 'One of the extras is no longer available. Choose again.' };
  const delivery = input.delivery ? settings.delivery.find((d) => d.id === String(input.delivery)) : null;
  if (input.delivery && !delivery) return { error: 'Choose a delivery option.' };

  const base = quote(product, input);
  if (base.error) return { error: base.error, priceOnRequest: Boolean(base.priceOnRequest) };
  const qty = base.qty, basePaise = toPaise(base.subtotal);
  const lines = base.lines.map((l) => ({ kind: 'base', label: l.label, detail: `${Number(l.qty).toLocaleString('en-IN')} × ${formatInr(toPaise(l.rate))} ${l.unit}`, paise: toPaise(l.total) }));
  const toQuote = [];
  let extrasPaise = 0;
  for (const id of chosen) {
    const rule = known.get(id);
    if (qty < rule.minQty) return { error: `${rule.label} starts at ${rule.minQty} pieces.` };
    if (rule.rate === null) { toQuote.push(rule.label); continue; }
    const paise = chargeAmount(rule, qty, basePaise);
    extrasPaise += paise;
    lines.push({ kind: 'extra', label: rule.label, detail: chargeDetail(rule, qty), paise });
  }
  const goods = basePaise + extrasPaise;
  const discount = bestDiscount(settings.discounts, { qty, basePaise: goods, now });
  const discountPaise = discount?.paise || 0;
  if (delivery && delivery.pricePaise === null) toQuote.push(delivery.label);
  const deliveryPaise = delivery?.pricePaise || 0;
  // MIS already taxed its own part when it returns GST; the store rate covers the rest.
  const misTax = toPaise(base.gst || 0);
  const taxable = goods - discountPaise - (misTax ? basePaise : 0);
  const taxPaise = misTax + (settings.tax.enabled && taxable > 0 ? percentOf(taxable, settings.tax.basisPoints) : 0);
  const totalPaise = goods - discountPaise + deliveryPaise + taxPaise;
  if (!Number.isSafeInteger(totalPaise)) return { error: 'This quantity is too large to price online. Ask us for a quotation.' };
  return {
    kind: 'estimate', qty, ratePaise: toPaise(base.lines[0]?.rate || 0), lines, toQuote,
    goodsPaise: goods, discount: discount ? { label: discount.label, paise: discountPaise } : null,
    delivery: delivery ? { label: delivery.label, paise: delivery.pricePaise } : null,
    tax: taxPaise ? { label: misTax && !settings.tax.enabled ? `GST ${base.gstPercent}%` : settings.tax.label, paise: taxPaise } : null,
    taxNote: taxPaise ? '' : 'Any applicable GST is confirmed in the final quotation.',
    totalPaise, effectivePaise: mulDiv(totalPaise, 1, qty), inputs: base.inputs || {}, options: { extras: chosen, delivery: delivery?.id || '' },
  };
}

/**
 * The cart's price engine takes and returns the MIS quote shape. Wrapping it
 * here means an extra ticked on the product page is priced in the cart by the
 * same rules.
 */
export function cartQuote(product, input, deps) {
  if (!input.extras?.length && !input.delivery) return deps.quote(product, input);
  const e = estimate(product, input, deps);
  if (e.error) return { error: e.error, priceOnRequest: e.priceOnRequest };
  const picks = [...(e.inputs.addons || []), ...e.lines.filter((l) => l.kind === 'extra').map((l) => ({ label: l.label })), ...e.toQuote.map((label) => ({ label: `${label} (to be quoted)` }))];
  return {
    qty: e.qty, inputs: { ...e.inputs, addons: picks }, lines: e.lines.map((l) => ({ label: l.label, qty: e.qty, rate: null, unit: l.detail, total: toRupees(l.paise) })),
    subtotal: toRupees(e.goodsPaise), gst: toRupees(e.tax?.paise || 0), total: toRupees(e.totalPaise), toQuote: e.toQuote,
  };
}
