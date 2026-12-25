import 'server-only';
import { cache } from 'react';

// Pages read the same shop API as customers' browsers, inside this process.
// `null` means "not available right now"; { status } explains anything else.
export const readShop = cache(async (path) => {
  const port = Number(process.env.SK_EMBEDDED_PORT);
  if (!Number.isInteger(port) || port < 1) return null;
  try {
    const res = await fetch(`http://127.0.0.1:${port}/_sk-store/api/storefront${path}`, { cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(8000) });
    if (res.status === 404 || res.status === 410) return { status: res.status };
    return res.ok ? await res.json() : null;
  } catch { return null; }
});
