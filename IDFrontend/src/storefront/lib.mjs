// Small helpers shared by server-rendered pages and the browser. No imports.

export const PHONE = '919372333633';
export const money = (rupees) => '₹' + Number(rupees || 0).toLocaleString('en-IN', { minimumFractionDigits: Number.isInteger(Number(rupees)) ? 0 : 2, maximumFractionDigits: 2 });
export const paise = (p) => money((p || 0) / 100);
export const count = (n) => Number(n || 0).toLocaleString('en-IN');

/** "₹7.70 per card", "From ₹600 for 1000 pcs", "Ask for price". */
export function priceText(card) {
  if (card.price == null) return 'Ask for price';
  if (card.unit === 'card' || card.unit === 'sq ft') return `${money(card.price)} per ${card.unit}`;
  return card.unit === 'piece' ? `From ${money(card.price)}` : `From ${money(card.price)} for ${card.unit}`;
}

const CLOUD = /^https:\/\/res\.cloudinary\.com\/[\w-]+\/image\/upload\//;
/** A Cloudinary photo at one width, in the smallest format the browser accepts. */
export const photo = (url, width, extra = '') => (CLOUD.test(url || '') ? url.replace('/image/upload/', `/image/upload/c_limit,w_${width},q_auto,f_auto${extra}/`) : url);
export const srcSet = (url, widths) => (CLOUD.test(url || '') ? widths.map((w) => `${photo(url, w)} ${w}w`).join(', ') : undefined);

export const waLink = (number, text) => `https://wa.me/${String(number || PHONE).replace(/\D/g, '')}${text ? '?text=' + encodeURIComponent(text) : ''}`;
/** Lets the customer choose who to send it to. */
export const waShare = (text) => 'https://wa.me/?text=' + encodeURIComponent(text);
const longDate = (iso) => (/^\d{4}-\d\d-\d\d$/.test(iso || '') ? new Date(iso + 'T00:00:00Z').toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : '');

/**
 * The message a customer sends about a product. Only lines with something in
 * them are included; blanks are left for the customer to fill in.
 */
export function productMessage({ product, origin, qty, estimatePaise, weddingDate, place, choices = [], ask }) {
  const line = (label, value) => `${label}: ${value || ''}`.trimEnd();
  return [
    'Hello SANJU SK Digital,', '', ask || (product.kind === 'wedding_card' ? 'I am interested in this wedding card.' : 'I am interested in this product.'), '',
    line('Product', product.name), ...(product.code ? [line('Product Code', product.code)] : []), line('Product Link', origin + product.url),
    line('Quantity', qty ? count(qty) : ''), ...(estimatePaise ? [line('Estimated Amount', paise(estimatePaise) + ' (website estimate)')] : []),
    line('Wedding Date', longDate(weddingDate)), line('Delivery Location', place), ...(choices.length ? [line('Selected Customisations', choices.join(', '))] : []), '',
    'Please share the final quotation and delivery details.',
  ].join('\n');
}
export const listMessage = ({ name, link, cards }) => ['Hello SANJU SK Digital,', '', `Please share a quotation for my shortlist${name ? ` “${name}”` : ''}:`, ...cards.map((c, i) => `${i + 1}. ${c.name}${c.code ? ` (${c.code})` : ''}`), ...(link ? ['', link] : [])].join('\n');

/** Current address with some parts changed; empty values are removed. Page 1 is never written. */
export function withParams(path, params, change = {}) {
  const next = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...params, ...change })) {
    const value = Array.isArray(v) ? v.join(',') : v;
    if (value !== undefined && value !== null && value !== '' && !(k === 'page' && Number(value) <= 1) && !(k === 'sort' && value === 'recommended')) next.set(k, value);
  }
  const s = next.toString();
  return s ? `${path}?${s}` : path;
}
/** The catalogue query a page was asked for, as plain strings. */
export function plainQuery(query) {
  return { ...(query.category ? { category: query.category } : {}), ...(query.q ? { q: query.q } : {}), ...(query.min != null ? { min: String(query.min) } : {}), ...(query.max != null ? { max: String(query.max) } : {}),
    ...(query.qty != null ? { qty: String(query.qty) } : {}), ...(query.photos ? { photos: '1' } : {}), ...Object.fromEntries(Object.entries(query.attrs).map(([k, v]) => [k, v.join(',')])), ...(query.sort !== 'recommended' ? { sort: query.sort } : {}) };
}
/** Add a page of results without repeating a card that moved between pages. */
export const mergeCards = (old, more) => { const seen = new Set(old.map((c) => c.id)); return [...old, ...more.filter((c) => !seen.has(c.id) && seen.add(c.id))]; };

export const SHOP = Object.freeze({
  name: 'SANJU SK Digital – Mahi Creation', short: 'SANJU SK Digital', phone: '+91 93723 33633', tel: '+919372333633',
  street: 'Krishnapura Ward, in front of Santoshi Mata Mandir', city: 'Gondia, Maharashtra 441601', hours: 'Monday to Saturday, 10 am to 8 pm', closed: 'Closed on Sunday',
  map: 'https://maps.google.com/maps?cid=9198516368001650236', email: 'skgondia@gmail.com', instagram: 'https://www.instagram.com/sanju.sk.digital', origin: 'https://www.sanjusk.in',
});
