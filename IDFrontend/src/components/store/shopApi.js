// Website cart for live MIS products. The cart belongs to this browser (its
// guest token, the same one the design studio uses) until the customer
// registers with a mobile number; then everything is attached to them.
// A separate axios instance: it never sends the staff login token.
import axios from 'axios';
import '../../api'; // sets the API base URL first
import { readGuestToken, writeGuestToken } from '../../studio/customerModel.mjs';

const http = axios.create({ timeout: 20000 });
const data = (request) => request.then((r) => r.data);

let pending = null;
export async function browserToken() {
  const existing = readGuestToken();
  if (existing) return existing;
  pending ??= http.post('/api/platform/guest-session')
    .then((r) => { writeGuestToken(r.data.token); return r.data.token; })
    .finally(() => { pending = null; });
  return pending;
}
const asBrowser = async () => ({ headers: { 'X-SK-Guest': await browserToken() } });

export const CART_EVENT = 'sk-cart-changed';
const COUNT_KEY = 'sk-cart-count';
export function cartCount() {
  try { return Math.max(0, Number(localStorage.getItem(COUNT_KEY)) || 0); } catch { return 0; }
}
function setCount(n) {
  try { localStorage.setItem(COUNT_KEY, String(n)); } catch { /* private mode */ }
  window.dispatchEvent(new CustomEvent(CART_EVENT, { detail: n }));
}

export function shopMessage(error, fallback = 'Something went wrong. Please try again.') {
  if (!error?.response) return 'No connection. Check your internet and try again.';
  if (error.response.status === 429) return 'Too many requests. Please wait a minute and try again.';
  return error.response.data?.message || fallback;
}

export const shopApi = {
  cart: async () => {
    const cart = await data(http.get('/api/shop/cart', await asBrowser()));
    setCount(cart.items.length);
    return cart;
  },
  add: async (body) => {
    const result = await data(http.post('/api/shop/cart/items', body, await asBrowser()));
    setCount(cartCount() + 1);
    return result;
  },
  // A wedding website: start the customer's own copy of the design, then put it in the cart.
  addWebsite: async (product) => {
    const { invitationId } = await data(http.post('/api/shop-website', { design: product.website.designSlug }, { baseURL: window.location.origin }));
    const line = await shopApi.add({ productUuid: product.productUuid, invitationId });
    return { ...line, editUrl: `/design/${invitationId}?edit=1` };
  },
  item: async (id) => data(http.get('/api/shop/cart/items/' + encodeURIComponent(id), await asBrowser())),
  update: async (id, body) => data(http.patch('/api/shop/cart/items/' + encodeURIComponent(id), body, await asBrowser())),
  photo: async (id, file) => {
    const form = new FormData();
    form.append('photo', file);
    return data(http.post('/api/shop/cart/items/' + encodeURIComponent(id) + '/photos', form, { ...(await asBrowser()), timeout: 120000 }));
  },
  remove: async (id) => {
    const result = await data(http.delete('/api/shop/cart/items/' + encodeURIComponent(id), await asBrowser()));
    setCount(Math.max(0, cartCount() - 1));
    return result;
  },
  register: async (body) => data(http.post('/api/shop/customer', body, await asBrowser())),
  confirm: async (body) => {
    const result = await data(http.post('/api/shop/cart/confirm', body, await asBrowser()));
    setCount(0);
    return result;
  },
};

export function newAttemptId() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}
