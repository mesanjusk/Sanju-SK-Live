import { permissionsFor } from './userAccounts.js';
import { WORKFLOW_STAGES } from './orderLifecycle.js';

const mobilePattern = /^(?:(?:\+91|91)[ -]?)?([6-9]\d{4})[ -]?(\d{5})$/;
const idPattern = /^[0-9a-f]{24}$/i;
const pageSize = 20;
export const customerHistoryLimit = pageSize + 1;

export function canLookupCustomerOrders(user) {
  if (!user || user.isActive === false) return false;
  return user.role === 'admin' || (user.role === 'manager' && permissionsFor(user.role, user.permissions).canManageOrders === true);
}

export function lookUpCustomerOrderInput(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body) ||
      Object.keys(body).some(key => !['mobile', 'before'].includes(key))) return null;
  const { mobile, before } = body;
  const match = typeof mobile === 'string' && mobile.length <= 16 && mobile.trim().match(mobilePattern);
  if (!match || (before != null && (typeof before !== 'string' || !idPattern.test(before)))) return null;
  return { phone: match[1] + match[2], before: before?.toLowerCase() ?? null };
}

export function customerOrderPage(rows) {
  const entries = rows.slice(0, pageSize).map(order => ({
    id: String(order._id),
    nameAtOrder: typeof order.customer?.name === 'string' ? order.customer.name.trim().slice(0, 80) : '',
    placedAt: order.createdAt instanceof Date && Number.isFinite(+order.createdAt) ? order.createdAt.toISOString() : null,
    stage: WORKFLOW_STAGES.includes(order.workflowStatus) ? order.workflowStatus : null,
  }));
  return { entries, nextBefore: rows.length > pageSize ? entries.at(-1).id : null };
}

// Per-process fixed-window caps; the shared authoritative store and its records are not written.
export function createCustomerLookupLimit({ now = Date.now, durationMs = 60_000, actorLimit = 20, globalLimit = 150 } = {}) {
  let windowStart = -Infinity, globalHits = 0;
  const hits = new Map();
  return function allow(actor) {
    if (typeof actor !== 'string' || !idPattern.test(actor)) return false;
    const time = now();
    if (time - windowStart >= durationMs) {
      windowStart = time;
      hits.clear();
      globalHits = 0;
    }
    actor = actor.toLowerCase();
    const count = hits.get(actor) || 0;
    if (count >= actorLimit || globalHits >= globalLimit) return false;
    hits.set(actor, count + 1);
    ++globalHits;
    return true;
  };
}
