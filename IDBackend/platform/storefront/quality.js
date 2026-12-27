// Is a product ready to be shown? One status per product, worked out from MIS
// data, website details and the price check, so nobody has to maintain it.

export const STATES = Object.freeze({
  draft: 'Draft', incomplete: 'Incomplete', ready: 'Ready for publication', published: 'Published',
  hidden: 'Hidden', out_of_stock: 'Out of stock', needs_review: 'Needs review',
});

// Names people type to fill a required box.
const PLACEHOLDER_NAME = /^(?:add|new|test(?:ing)?|demo|sample|dummy|untitled|n\/?a|none|nil|xyz|abc|item|product|category|[\W_\d]*)$/i;
export const isPlaceholderName = (name) => PLACEHOLDER_NAME.test(String(name ?? '').trim());
const sameName = (name) => String(name ?? '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const singular = (name) => sameName(name).replace(/(\p{L}{3,})s\b/gu, '$1');

/**
 * productUuid -> the product it repeats. Same name ignoring case, spacing,
 * punctuation and plural "s". The copy with a photo, then a price, is kept.
 */
export function findDuplicates(products) {
  const groups = new Map();
  for (const p of products) {
    if (p.kind === 'wedding_card' || p.baseUuid || p.unlisted) continue; // card codes and design names are unique in MIS
    const key = singular(p.title);
    if (key) groups.set(key, [...(groups.get(key) || []), p]);
  }
  const out = new Map();
  const worth = (p) => (p.images?.length && !p.imagePlaceholder ? 4 : 0) + (p.startingPrice != null ? 2 : 0) + (p.details ? 1 : 0);
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    const [keep, ...rest] = [...list].sort((a, b) => worth(b) - worth(a) || (a.createdAt || 0) - (b.createdAt || 0) || a.productUuid.localeCompare(b.productUuid));
    for (const p of rest) out.set(p.productUuid, keep.productUuid);
  }
  return out;
}

/**
 * { state, problems: [text], listed, prominent }
 * listed: customers can find it. prominent: may be featured (has a photo).
 */
export function productQuality(product, merch, { duplicateOf, requireApproval = false } = {}) {
  const hasPhoto = Boolean(product.images?.length) && !product.imagePlaceholder;
  const problems = [];
  if (!hasPhoto) problems.push('No photo');
  if (product.priceHeld) problems.push('Price waiting for approval');
  else if (product.startingPrice == null) problems.push('No price');
  if (!(merch?.description || product.details?.description)) problems.push('No description');
  const placeholder = isPlaceholderName(product.title);
  if (placeholder) problems.unshift('The name is a placeholder');
  if (duplicateOf) problems.unshift('Same name as another product');

  let state;
  if (merch?.visibility === 'hidden') state = 'hidden';
  else if (merch?.visibility === 'draft') state = 'draft';
  else if (merch?.availability === 'out_of_stock') state = 'out_of_stock';
  else if (placeholder || duplicateOf || product.priceHeld) state = 'needs_review';
  else if (!hasPhoto || product.startingPrice == null) state = 'incomplete';
  else state = requireApproval && merch?.visibility !== 'published' ? 'ready' : 'published';

  // Incomplete items stay findable (that is how the shop works today) but are
  // never featured. Placeholders, repeats and unapproved items are not listed.
  const listed = !['hidden', 'draft', 'ready'].includes(state) && !placeholder && !duplicateOf;
  return { state, problems, hasPhoto, listed, prominent: listed && hasPhoto && state !== 'out_of_stock' };
}
