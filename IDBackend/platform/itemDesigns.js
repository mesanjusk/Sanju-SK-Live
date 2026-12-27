// One MIS item or wedding card can have many designs (MIS → Website Designs),
// and each design its own photos, page and add-ons. A design is a product of its
// own here; the item keeps the price. The cart line and the order name both:
// the item, and the design with the photo the customer was looking at.
//
// An item without designs but with several photos works the same way: the photo
// is kept. The photos of a wedding card without designs are only views of it.

export class DesignChoiceError extends Error {}

const label = (d) => (d.name && d.code && d.name !== d.code ? `${d.name} (${d.code})` : d.name || d.code || '');

/** What the customer picked, checked against the live item. null when there is nothing to pick. */
export function pickDesign(product, input = {}) {
  const at = (list) => { const n = Number(input.photo); return Number.isInteger(n) && n >= 0 && n < list.length ? n : 0; };
  if (product.baseUuid) {
    const photo = at(product.images);
    return { designUuid: product.designUuid, name: product.designName, code: product.designCode, photo, image: product.images[photo] };
  }
  if (product.designs?.length) { // the item itself, from an address or a cart saved before designs were products
    if (!input.designUuid) return null;
    const d = product.designs.find((x) => x.designUuid === input.designUuid);
    if (!d) throw new DesignChoiceError('This design is no longer available. Please choose another one.');
    const photo = at(d.images);
    return { designUuid: d.designUuid, name: d.name, code: d.code, photo, image: d.images[photo] };
  }
  const images = product.imagePlaceholder ? [] : product.images || [];
  if (product.kind === 'wedding_card' || product.website || images.length < 2 || input.photo == null) return null;
  const photo = at(images);
  return { designUuid: '', name: '', code: '', photo, image: images[photo] };
}

/** The photos the print studio and the order work with: the chosen design's, else the item's. */
export function lineImages(product, design) {
  const images = design?.designUuid && !product?.baseUuid ? product?.designs?.find((d) => d.designUuid === design.designUuid)?.images : product?.images;
  return images?.length ? images : design?.image ? [design.image] : product?.images || [];
}

/** The item's name on a line; its design is named next to it. */
export const lineTitle = (product) => product.baseTitle || product.title;

/** "Doctor Blue (VC-012)", or "Photo 4" for an item without designs. */
export const designLabel = (design) => (design ? label(design) || `Photo ${(design.photo || 0) + 1}` : '');

/** For the cart, the customer's order page and staff. */
export const publicDesign = (design) => (design ? { designUuid: design.designUuid, label: designLabel(design), photo: design.photo || 0 } : null);
