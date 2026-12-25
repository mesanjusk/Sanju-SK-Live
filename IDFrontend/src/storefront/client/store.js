// What this browser remembers for the shop: its private session, shortlist,
// compare list and recently viewed cards. The server keeps the real shortlist;
// the copy here makes hearts instant and works through a bad connection.
import { useSyncExternalStore } from 'react';
import { browserToken } from '../../components/store/shopApi';
import { trackAnalyticsEvent } from '../../hooks/analytics.js';
import { api } from './http.js';

const read = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
const write = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode */ } };

export const mine = async (path, options = {}) => api(path, { ...options, headers: { ...options.headers, 'X-SK-Guest': await browserToken() } });

// ---- tiny shared lists -------------------------------------------------------------
function createList(key, max) {
  let value = null;
  const listeners = new Set(), EMPTY = [];
  const get = () => (value ??= typeof window === 'undefined' ? EMPTY : read(key, []).filter((x) => typeof x === 'string').slice(0, max));
  const set = (next) => { value = next.slice(0, max); write(key, value); listeners.forEach((fn) => fn()); };
  if (typeof window !== 'undefined') window.addEventListener('storage', (e) => { if (e.key === key) { value = null; listeners.forEach((fn) => fn()); } });
  return { get, set, use: () => useSyncExternalStore((fn) => { listeners.add(fn); return () => listeners.delete(fn); }, get, () => EMPTY) };
}
export const saved = createList('sk_shortlist_v1', 200);
export const compared = createList('sk_compare_v1', 4);
export const recent = createList('sk_recent_v1', 16);
export const seeProduct = (id) => recent.set([id, ...recent.get().filter((x) => x !== id)]);
export const toggleCompare = (id) => { const now = compared.get(); if (now.includes(id)) compared.set(now.filter((x) => x !== id)); else if (now.length < 4) compared.set([...now, id]); else return false; return true; };

/** Save or remove a card. The heart changes at once and goes back if the server refuses. */
export async function toggleSaved(id, list = '') {
  const before = saved.get(), on = !before.includes(id);
  saved.set(on ? [id, ...before] : before.filter((x) => x !== id));
  if (on) trackAnalyticsEvent('favorite_save', { productId: id });
  try { await mine('/api/storefront/shortlists/save', { method: 'POST', body: { product: id, saved: on, list } }); } catch (error) {
    if (error.status === 422 || error.status === 404) saved.set(before);
    throw error;
  }
  return on;
}

/** The phone's own share sheet, or copy the link. Returns 'shared', 'copied' or ''. */
export async function shareLink({ title, text, url, productId = '' }) {
  trackAnalyticsEvent('product_share', { productId });
  if (navigator.share) { try { await navigator.share({ title, text, url }); return 'shared'; } catch (e) { if (e?.name === 'AbortError') return ''; } }
  try { await navigator.clipboard.writeText(url); return 'copied'; } catch { window.prompt('Copy this link', url); return ''; }
}
export function attemptId() { const b = crypto.getRandomValues(new Uint8Array(16)); return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join(''); }
