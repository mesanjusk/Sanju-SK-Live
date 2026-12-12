// "More like this" for the Pinterest-style product page: same category first,
// then products that share words in the title, then the rest of the catalogue.
// Pure and deterministic so the grid does not reshuffle on every visit.

const words = (title) => new Set(String(title || '').toLowerCase().split(/[^a-z0-9ऀ-ॿ]+/).filter((w) => w.length > 2));

export function relatedProducts(products, product, limit = 24) {
  if (!product) return [];
  const own = words(product.title);
  const scored = [];
  for (const p of products) {
    if (p.productUuid === product.productUuid) continue;
    let score = 0;
    if (p.categoryId && p.categoryId === product.categoryId) score += 10;
    if (p.kind === product.kind) score += 2;
    for (const w of words(p.title)) if (own.has(w)) score += 3;
    if (p.images?.length && !p.imagePlaceholder) score += 1;
    scored.push({ p, score });
  }
  scored.sort((a, b) => b.score - a.score || a.p.title.localeCompare(b.p.title));
  return scored.slice(0, Math.max(1, Math.min(60, limit))).map((s) => s.p);
}
