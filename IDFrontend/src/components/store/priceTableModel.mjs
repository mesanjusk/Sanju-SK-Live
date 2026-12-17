// Items priced from their MIS "Options & prices" (size, GSM, paper…).
// Pure helpers for the product page, the cart and the print studio.

const rupees = (value) => '₹' + Number(value || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });

export const isPriceTable = (p) => (p?.pricing?.pricingType || p?.pricingType) === 'price_table';
export const tableMode = (p) => p?.pricing?.mode || '';
export const tableUnitWord = (p) => (p?.pricing?.sizeUnit === 'in' ? 'inches' : 'feet');

/** "From ₹600 / 1000 pcs", "From ₹2 each", "₹12 / sq ft". */
export function priceTableLabel(p) {
  if (p?.startingPrice == null) return 'Ask for price';
  const mode = tableMode(p);
  if (mode === 'sqft') return `${rupees(p.startingPrice)} / sq ft`;
  if (mode === 'pack' && p.pricing?.startingQty) return `From ${rupees(p.startingPrice)} / ${p.pricing.startingQty} pcs`;
  return `From ${rupees(p.startingPrice)} each`;
}

/** Picking an option clears the ones asked after it (they depend on it). */
export function pickChoice(options, choices, key, value) {
  const next = {};
  for (const o of options || []) {
    if (o.key === key) { if (value) next[key] = value; break; }
    if (choices?.[o.key]) next[o.key] = choices[o.key];
  }
  return next;
}

/** The server's answer folded back in: one-value lists are picked for the customer. */
export function resolvedChoices(serverOptions) {
  const out = {};
  for (const o of serverOptions || []) if (o.value) out[o.key] = o.value;
  return out;
}

export const sameChoices = (a = {}, b = {}) => JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort());

/** Ready to price: every option answered and, for sq ft lists, a size. */
export function choicesReady(p, value) {
  if (!value?.choicesComplete) return false;
  if (tableMode(p) === 'sqft') return Number(value.width) > 0 && Number(value.height) > 0;
  return true;
}

/** What the cart and the quote are sent for a price-list item. */
export function priceTableBody(p, value) {
  const body = { choices: { ...(value?.choices || {}) } };
  if (tableMode(p) === 'sqft') Object.assign(body, { width: Number(value.width), height: Number(value.height), sizeUnit: p.pricing.sizeUnit });
  return body;
}
