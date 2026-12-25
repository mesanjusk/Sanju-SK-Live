// One small fetch wrapper for the shop pages (the older app keeps axios).
const BASE = import.meta.env.VITE_SK_STORE_EMBEDDED === '1' ? '/_sk-store' : (import.meta.env.VITE_API_BASE_URL || '');

/** Fire and forget; survives the page being closed. */
export function request(method, path, body) {
  try { fetch(BASE + path, { method, keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => {}); } catch { /* old browser */ }
}

export class ApiError extends Error { constructor(message, status) { super(message); this.status = status; } }
/** JSON in, JSON out. Errors carry a message that can be shown as it is. */
export async function api(path, { method = 'GET', body, headers, signal, timeout = 20000 } = {}) {
  const limit = AbortSignal.timeout?.(timeout);
  let res;
  try {
    res = await fetch(BASE + path, { method, headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...headers }, body: body === undefined ? undefined : JSON.stringify(body), signal: signal && limit && AbortSignal.any ? AbortSignal.any([signal, limit]) : signal || limit });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new ApiError('No connection. Check your internet and try again.', 0);
  }
  if (res.status === 204) return null;
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status === 429 ? 'Too many tries. Please wait a minute.' : data?.message || 'Something went wrong. Please try again.', res.status);
  return data;
}
