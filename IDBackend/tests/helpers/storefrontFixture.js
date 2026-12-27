// A catalogue shaped like the live one: numbered wedding cards without photos,
// a few prices typed per 100, a group called "Add", repeated names.
import { buildCatalog, priceQuote } from '../../utils/misCatalog.js';

const card = (code, originalPrice, extra = {}) => ({ brand: 'M', code: String(code), originalPrice, printingCharge: 350, packingCharge: 50, designCharge: 500, nameLabelCharge: 2, ...extra });
const photo = (n) => ({ url: `https://res.cloudinary.com/demo/image/upload/v1/card-${n}.jpg` });
export const inputs = () => ({
  groups: [{ Item_group_uuid: 'g-add', Item_group: 'Add' }, { Item_group_uuid: 'g-print', Item_group: 'CMYK Print' }, { Item_group_uuid: 'g-vc', Item_group: 'Visiting Card' }, { Item_group_uuid: 'g-wed', Item_group: 'Wedding Card' }],
  items: [['i-add', 'Add', 'Add'], ['i-video', 'Wedding Video', 'Add'], ['i-inv', 'Invitation Card', 'CMYK Print'], ['i-inv2', 'invitation  cards', 'CMYK Print'], ['i-acr', 'Acrylic', 'CMYK Print'], ['i-vc', 'Visiting card Matt', 'Visiting Card'], ['i-bill', 'Bill Book', 'CMYK Print']]
    .map(([Item_uuid, Item_name, Item_group]) => ({ Item_uuid, Item_name, Item_group })),
  rateCards: [{ itemUuid: 'i-acr', pricingType: 'per_sqft', ratePerSqft: 350 }, { itemUuid: 'i-bill', pricingType: 'slab', slabs: [{ minQty: 1, maxQty: 9, ratePerPiece: 90 }, { minQty: 10, maxQty: 0, ratePerPiece: 120 }] }],
  webProfiles: [{ itemUuid: 'i-vc', status: 'published', description: 'Matt cards', material: '300 GSM art card', images: [photo('vc')], seo: { slug: 'visiting-card-matt' } }],
  weddingParent: { Item_uuid: 'i-wed', Item_name: 'Wedding Card', Item_group: 'Wedding Card', weddingCardVariants: [
    ...[501, 502, 503, 504, 505, 506].map((c, i) => card(c, [550, 640, 640, 680, 680, 730][i])),
    card(507, 7.3), card(508, 7), card(509, 7), card(510, 9, { images: [photo(510)] }), card(511, 10.4), card(329, 21), card(330, 22), card(331, 22), card(332, 24), card(333, 25, { images: [photo(333)] }), card(334, 12), card(335, 60),
  ] },
  publishUnpriced: true, publishWithoutImage: true,
});
export const fixtureCatalogue = (more = {}) => buildCatalog({ ...inputs(), ...more });
export const quote = (product, input) => priceQuote(product, input, { secret: 'test' });
export const find = (list, title) => list.find((p) => p.title === title || p.misTitle === title);
