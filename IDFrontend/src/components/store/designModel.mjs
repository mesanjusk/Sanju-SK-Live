// One item, many designs, each with its own photos (IDBackend/platform/itemDesigns.js).

export const designName = (d) => (d?.name && d.code && d.name !== d.code ? `${d.name} (${d.code})` : d?.name || d?.code || 'Design');

/** The design being looked at: the one in the address, else the first. */
export const chosenDesign = (product, designUuid) => {
  const designs = product?.designs || [];
  return designs.find((d) => d.designUuid === designUuid) || designs[0] || null;
};

/** Photos to swipe through: the design's own first, then the item's general ones. */
export function photosOf(product, design) {
  const own = product?.imagePlaceholder ? [] : product?.images || [], alts = product?.imageAlts || [];
  if (!design) return own.map((src, i) => ({ src, alt: alts[i] || product.title }));
  const name = `${product.title}, ${designName(design)}`;
  return [
    ...design.images.map((src, i) => ({ src, alt: design.imageAlts?.[i] || name })),
    ...own.filter((src) => !product.designs.some((d) => d.images.includes(src))).map((src) => ({ src, alt: alts[own.indexOf(src)] || product.title })),
  ];
}

/** What goes into the cart, so our studio knows which design was meant. */
export function choiceOf(product, design, photo) {
  if (design) return { designUuid: design.designUuid, photo: photo < design.images.length ? photo : 0 };
  return product?.images?.length > 1 ? { photo } : {};
}
