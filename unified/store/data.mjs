import 'server-only';
import { cache } from 'react';

// Server pages read the same API customers' browsers use, inside this process.
// `null` means "not available right now"; { status } explains anything else.
export const read = cache(async (path) => {
  const port = Number(process.env.SK_EMBEDDED_PORT);
  if (!Number.isInteger(port) || port < 1) return null;
  try {
    const res = await fetch(`http://127.0.0.1:${port}/_sk-store/api/storefront${path}`, { cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(12000) });
    if (res.status === 404 || res.status === 410) return { status: res.status };
    return res.ok ? await res.json() : null;
  } catch { return null; }
});

/** Are there published digital designs to link to? Asked at most every five minutes. */
let designs = { at: 0, value: { invitations: false, pdfs: false } };
export async function nativeDesigns() {
  if (Date.now() - designs.at < 300_000) return designs.value;
  designs.at = Date.now();
  try {
    const { snapshotDb, publicCatalogue } = await import('@/lib/sk-snapshot.mjs');
    const c = await Promise.race([snapshotDb().then(publicCatalogue), new Promise((resolve) => { setTimeout(resolve, 1500, null).unref?.(); })]);
    if (c) designs.value = { invitations: Boolean(c.themes?.length), pdfs: Boolean(c.weddingPdfs?.length) };
  } catch { /* keep the last answer */ }
  return designs.value;
}

/** Only known filter names go on to the API. */
export function queryString(params, extra = {}) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...params, ...extra })) {
    const value = (Array.isArray(v) ? v : [v]).filter((x) => typeof x === 'string' && x).join(',');
    if (value && /^[a-zA-Z]{1,20}$/.test(k)) q.set(k, value.slice(0, 200));
  }
  const s = q.toString();
  return s ? '?' + s : '';
}
export const preview = process.env.NEXT_PUBLIC_SK_PREVIEW === '1';
