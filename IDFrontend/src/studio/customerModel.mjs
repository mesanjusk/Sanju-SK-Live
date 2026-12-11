// Customer personalisation: which fields a template offers, their current
// values, client-side checks (the server re-checks everything), and the small
// amount of state a browser keeps between visits. No Fabric.js here.

const DEVANAGARI = /[ऀ-ॿ]/;

function walk(layers, fn) {
  for (const layer of layers) {
    fn(layer);
    if (layer.type === 'group') walk(layer.children, fn);
  }
}

/** Customer-editable layers, in page and stacking order (top of page first). */
export function customerFieldsOf(doc) {
  const out = [];
  doc.pages.forEach((page, pageIndex) => {
    const fields = [];
    walk(page.layers, layer => {
      if (layer.customer?.editable) fields.push({ pageIndex, pageName: page.name, layer });
    });
    // Reading order: top to bottom, then left to right.
    fields.sort((a, b) => a.layer.y - b.layer.y || a.layer.x - b.layer.x);
    out.push(...fields);
  });
  return out.map(({ pageIndex, pageName, layer }) => ({
    layerId: layer.id,
    type: layer.type,
    pageIndex,
    pageName,
    label: layer.customer.label || (layer.type === 'image' ? 'Photo' : 'Text'),
    policy: layer.customer,
  }));
}

export function findLayer(doc, layerId) {
  let found = null;
  for (const page of doc.pages) walk(page.layers, l => { if (l.id === layerId) found = l; });
  return found;
}

/** Problems that would stop ordering, keyed by layer id. */
export function validateFields(doc) {
  const problems = {};
  for (const field of customerFieldsOf(doc)) {
    const layer = findLayer(doc, field.layerId);
    const p = field.policy;
    if (field.type === 'text') {
      const text = layer.text ?? '';
      if (p.required && !text.trim()) problems[field.layerId] = 'Please fill in ' + field.label + '.';
      else if (p.maxLength && text.length > p.maxLength) problems[field.layerId] = 'Use at most ' + p.maxLength + ' characters.';
    }
  }
  return problems;
}

/** True when the text uses Hindi/Marathi letters but the chosen font cannot show them. */
export function needsDevanagariFont(text, fontFamily, fonts) {
  if (!DEVANAGARI.test(text ?? '')) return false;
  const font = fonts.find(f => f.family === fontFamily);
  return font ? font.script !== 'devanagari' : true;
}

/** Remove characters the server rejects (control characters other than newline/tab). */
export function cleanText(value, maxLength) {
  const clean = String(value ?? '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '');
  return maxLength ? clean.slice(0, maxLength) : clean;
}

// ---- browser state ------------------------------------------------------------

const TOKEN_KEY = 'sk-guest-token';
const DRAFT_PREFIX = 'sk-personalise:';
const ORDERS_KEY = 'sk-recent-orders';

function storage(store) {
  return store ?? globalThis.localStorage;
}

export function readGuestToken(store) {
  const value = storage(store)?.getItem(TOKEN_KEY);
  return value && /^[A-Za-z0-9_-]{43}$/.test(value) ? value : null;
}
export function writeGuestToken(token, store) {
  storage(store)?.setItem(TOKEN_KEY, token);
}

/** Draft for a product: { designUuid, attemptId }. */
export function readDraft(productUuid, store) {
  try {
    const raw = JSON.parse(storage(store)?.getItem(DRAFT_PREFIX + productUuid) ?? 'null');
    if (raw && typeof raw.designUuid === 'string' && typeof raw.attemptId === 'string') return raw;
  } catch { /* ignore a damaged entry */ }
  return null;
}
export function writeDraft(productUuid, draft, store) {
  storage(store)?.setItem(DRAFT_PREFIX + productUuid, JSON.stringify(draft));
}
export function clearDraft(productUuid, store) {
  storage(store)?.removeItem(DRAFT_PREFIX + productUuid);
}

/** Order attempt id: stable across retries of the same submit, new per draft. */
export function newAttemptId() {
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(18));
  return 'web-' + Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
}

/** Keep the last few orders (number + tracking link) on this device only. */
export function rememberOrder(order, store) {
  try {
    const list = JSON.parse(storage(store)?.getItem(ORDERS_KEY) ?? '[]');
    const next = [order, ...list.filter(o => o.orderNumber !== order.orderNumber)].slice(0, 10);
    storage(store)?.setItem(ORDERS_KEY, JSON.stringify(next));
  } catch {
    storage(store)?.setItem(ORDERS_KEY, JSON.stringify([order]));
  }
}

export function trackingPath(trackingRef, trackingToken) {
  return /^[a-f0-9]{24}$/.test(trackingRef ?? '') && /^[a-f0-9]{64}$/.test(trackingToken ?? '')
    ? '/track-order#' + trackingRef + '.' + trackingToken
    : '/track-order';
}

export const rupees = paise => '₹' + (Math.round(paise) / 100).toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 });

/**
 * Price shown before ordering. Mirrors the server's priceForQuantity; the
 * server still prices the order itself. null = needs a quotation.
 */
export function estimatePrice(product, quantity) {
  const q = Number(quantity);
  if (!Number.isSafeInteger(q) || q < 1 || q > 100000) return null;
  const tiers = Array.isArray(product?.quantityPricing) ? product.quantityPricing : [];
  const tier = tiers.filter(t => q >= Number(t.minQty) && (!t.maxQty || q <= Number(t.maxQty)))
    .sort((a, b) => Number(b.minQty) - Number(a.minQty))[0];
  const unit = tiers.length ? Number(tier?.price) : Number(product?.price);
  if (!Number.isFinite(unit) || unit <= 0) return null;
  return { unit, totalPaise: Math.round(unit * q * 100) };
}

export function minimumQuantity(product) {
  const tiers = Array.isArray(product?.quantityPricing) ? product.quantityPricing : [];
  const mins = tiers.map(t => Number(t.minQty)).filter(n => Number.isSafeInteger(n) && n > 0);
  return mins.length ? Math.min(...mins) : 1;
}

const FIELD_TO_PROP = { text: 'text', fontFamily: 'fontFamily', fontSize: 'fontSize', fill: 'fill', fontWeight: 'fontWeight', fontStyle: 'fontStyle', underline: 'underline', image: 'assetUuid' };

/** Apply permitted edits to a copy of the document for an instant preview. */
export function applyEditsLocally(doc, edits) {
  const copy = structuredClone(doc);
  for (const [layerId, change] of Object.entries(edits)) {
    const layer = findLayer(copy, layerId);
    if (!layer?.customer?.editable) continue;
    for (const [field, value] of Object.entries(change)) {
      if (!layer.customer.fields.includes(field) || !FIELD_TO_PROP[field]) continue;
      layer[FIELD_TO_PROP[field]] = value;
      if (field === 'text') layer.script = DEVANAGARI.test(value) ? 'devanagari' : 'latin';
    }
  }
  return copy;
}

/** Merge new edits into a pending batch (later values win). */
export function mergeEdits(pending, layerId, change) {
  return { ...pending, [layerId]: { ...(pending[layerId] ?? {}), ...change } };
}
