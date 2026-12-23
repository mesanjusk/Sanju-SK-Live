import { createHmac } from 'node:crypto';
import { secureEqualHex } from './commerce.js';

/** Meta signs the exact request bytes with the app secret (X-Hub-Signature-256). */
export function isMetaSignatureValid(rawBody, header, appSecret) {
  if (!appSecret || !Buffer.isBuffer(rawBody) || typeof header !== 'string' || !header.startsWith('sha256=')) return false;
  return secureEqualHex(createHmac('sha256', appSecret).update(rawBody).digest('hex'), header.slice(7));
}

export const escapeRegex = value => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Meta re-sends a message it thinks was missed; each message id is handled once. */
export function createMessageGuard({ alreadySaved, remember = 1000 }) {
  const seen = new Set();
  return async id => {
    if (!id) return true;
    if (seen.has(id)) return false;
    seen.add(id);
    if (seen.size > remember) seen.delete(seen.values().next().value);
    return !await alreadySaved(id);
  };
}
