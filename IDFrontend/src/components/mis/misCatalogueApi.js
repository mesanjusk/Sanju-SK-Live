// Live products and prices from the MIS database (read-only, customer-safe).
import api from '../../api';
import { isPriceTable, priceTableLabel } from '../store/priceTableModel.mjs';

const base = '/api/mis-catalogue';

export async function fetchMisCategories() {
  const { data } = await api.get(`${base}/categories`);
  return Array.isArray(data?.result) ? data.result : [];
}

export async function fetchMisProducts({ category = '', q = '', offset = 0, limit = 40 } = {}) {
  const { data } = await api.get(`${base}/products`, { params: { category: category || undefined, q: q || undefined, offset, limit } });
  return { products: Array.isArray(data?.result) ? data.result : [], total: Number(data?.total) || 0 };
}

export async function fetchMisProduct(productUuid) {
  const { data } = await api.get(`${base}/products/${encodeURIComponent(productUuid)}`);
  return data?.result || null;
}

/** Items with MIS "Options & prices": the options still possible after the earlier picks. */
export async function fetchMisChoices(productUuid, choices) {
  const { data } = await api.post(`${base}/price-choices`, { productUuid, choices });
  return data?.result || null;
}

export async function fetchMisQuote(body) {
  const { data } = await api.post(`${base}/price-quote`, body);
  return data?.result || null;
}

export const rupees = (value) => '₹' + Number(value || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });

/** Wedding websites have one price for the whole website, or none. */
export const websitePrice = (total) => (Number(total) ? rupees(total) : 'Free');

export function priceLabel(product) {
  if (product.kind === 'website') return websitePrice(product.startingPrice);
  if (product.priceOnRequest || product.startingPrice == null) return 'Ask for price';
  if (isPriceTable(product)) return priceTableLabel(product);
  if (product.pricing?.pricingType === 'per_sqft') return `${rupees(product.startingPrice)} / sq ft`;
  if (product.kind === 'wedding_card') return `${rupees(product.startingPrice)} / card`;
  return `From ${rupees(product.startingPrice)}`;
}

export function whatsappLink(number, text) {
  return `https://wa.me/${String(number).replace(/\D/g, '')}?text=${encodeURIComponent(text)}`;
}

export async function fetchMisRelated(productUuid, limit = 24) {
  const { data } = await api.get(`${base}/products/${encodeURIComponent(productUuid)}/related`, { params: { limit } });
  return Array.isArray(data?.result) ? data.result : [];
}
