// Every design of an item or wedding card is a product of its own
// (IDBackend/platform/itemDesigns.js); its page also shows the item's other designs.

export const designName = (d) => (d?.name && d.code && d.name !== d.code ? `${d.name} (${d.code})` : d?.name || d?.code || 'Design');

/** The item's own old address, or a link shared before designs had pages: where to go instead. */
export function designAddress(product, designUuid) {
  if (!product?.unlisted || !product.designs?.length) return '';
  const d = product.designs.find((x) => x.designUuid === designUuid) || product.designs[0];
  return '/catalogue/' + d.productUuid;
}

/** Photos to swipe through. */
export function photosOf(product) {
  const own = product?.imagePlaceholder ? [] : product?.images || [];
  return own.map((src, i) => ({ src, alt: product.imageAlts?.[i] || product.title }));
}

/** What goes into the cart next to the product, so our studio knows which photo was meant. */
export const choiceOf = (product, photo) => (product?.images?.length > 1 && !product.imagePlaceholder ? { photo } : {});
