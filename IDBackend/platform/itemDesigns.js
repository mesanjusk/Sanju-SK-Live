// One MIS item can have many designs (MIS → Website Designs), and each design
// its own photos. The item keeps the price; the customer's choice of design is
// kept on the cart line and the order.
//
// An item without designs but with several photos works the same way: the photo
// the customer was looking at is kept. Wedding cards are already one product
// for each card, so their photos are only views of the same card.

export class DesignChoiceError extends Error {}

const label = (d) => (d.name && d.code && d.name !== d.code ? `${d.name} (${d.code})` : d.name || d.code || '');

/** What the customer picked, checked against the live item. null when there is nothing to pick. */
export function pickDesign(product, input = {}) {
  const at = (list) => { const n = Number(input.photo); return Number.isInteger(n) && n >= 0 && n < list.length ? n : 0; };
  if (product.designs?.length) {
    if (!input.designUuid) return null; // ordered from a page that does not show designs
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
  const images = design?.designUuid ? product?.designs?.find((d) => d.designUuid === design.designUuid)?.images : product?.images;
  return images?.length ? images : design?.image ? [design.image] : product?.images || [];
}

/** "Doctor Blue (VC-012)", or "Photo 4" for an item without designs. */
export const designLabel = (design) => (design ? label(design) || `Photo ${(design.photo || 0) + 1}` : '');

/** For the cart, the customer's order page and staff. */
export const publicDesign = (design) => (design ? { designUuid: design.designUuid, label: designLabel(design), photo: design.photo || 0 } : null);
