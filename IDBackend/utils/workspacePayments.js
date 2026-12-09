import { canManageOrderFinance } from './workspaceAccess.js';

const idPattern = /^[0-9a-f]{24}$/i;
const pageSize = 25;
const statuses = ['pending_quote', 'quoted', 'pending_payment', 'paid', 'refunded'];
export const workspacePaymentsLimit = pageSize + 1;
export function canViewWorkspacePayments(user) {
  return (user?.role === 'admin' || user?.role === 'manager') && canManageOrderFinance(user);
}

export function parseWorkspacePaymentQuery(query) {
  if (!query || Object.keys(query).some(key => !['before', 'order'].includes(key))) return null;
  const { before, order } = query;
  if ((before !== undefined && order !== undefined) ||
      [before, order].some(id => id !== undefined && (typeof id !== 'string' || !idPattern.test(id)))) return null;
  return { before: before?.toLowerCase(), order: order?.toLowerCase() };
}

export const workspacePaymentFields = {
  _id: 1, createdAt: 1, workflowStatus: 1, status: 1, amountPaise: 1, quotedAmountPaise: 1,
  offlineCollectedPaise: 1, refundedPaise: 1, currency: 1,
  // Gateway IDs and timestamps used as evidence are not selected into Node or returned to clients.
  captureEvidence: { $and: [
    { $eq: [{ $type: '$paidAt' }, 'date'] },
    { $eq: [{ $type: '$gatewayPaymentId' }, 'string'] },
    { $ne: ['$gatewayPaymentId', ''] },
  ] },
};

function paise(n) {
  return Number.isSafeInteger(n) && n > 0 ? n : 0;
}

function workspacePaymentRow(order) {
  const rupees = order.currency === 'INR';
  const quoted = rupees ? paise(order.quotedAmountPaise) : 0;
  const amount = rupees ? paise(order.amountPaise) : 0;
  const offline = rupees ? paise(order.offlineCollectedPaise) : 0;
  const refund = rupees ? paise(order.refundedPaise) : 0;
  const gatewayState = order.status === 'paid' || order.status === 'refunded';
  const captured = gatewayState && order.captureEvidence === true ? amount : 0;
  const cancelled = order.workflowStatus === 'cancelled';
  const invalidMoney = [order.quotedAmountPaise, order.amountPaise, order.offlineCollectedPaise, order.refundedPaise]
    .some(value => value !== undefined && (!Number.isSafeInteger(value) || value < 0));
  const review = !rupees || invalidMoney || !statuses.includes(order.status) || (gatewayState && !captured) || (!captured && (refund > 0 || order.captureEvidence === true)) ||
    (captured > 0 && (refund > captured || (order.status === 'refunded' && refund !== captured) ||
      (order.status === 'paid' && refund === captured)));
  let state = 'awaiting_quote';
  if (review) state = 'needs_review';
  else if (captured && refund === captured) state = 'gateway_refunded';
  else if (captured && refund > 0) state = 'gateway_partially_refunded';
  else if (captured) state = 'gateway_captured';
  else if (order.status === 'pending_payment') state = 'awaiting_gateway';
  else if (cancelled) state = 'cancelled';
  else if (offline > 0) state = 'offline_recorded';
  else if (order.status === 'quoted' && quoted > 0) state = 'quoted';
  else if (order.status === 'quoted') state = 'needs_review';

  const comparable = order.status === 'quoted' && !cancelled && !review && quoted > 0;
  return {
    id: String(order._id),
    placedAt: order.createdAt instanceof Date && Number.isFinite(+order.createdAt) ? order.createdAt.toISOString() : null,
    state,
    productionCancelled: cancelled,
    quotePaise: quoted || null,
    pendingGatewayPaise: state === 'awaiting_gateway' ? amount || null : null,
    gatewayCapturedPaise: captured && !review ? captured : null,
    gatewayRefundPaise: captured && !review ? refund : null,
    offlineRecordedPaise: rupees && !invalidMoney ? offline : null,
    estimatedBalancePaise: comparable && offline <= quoted ? quoted - offline : null,
    offlineExceedsQuote: comparable && offline > quoted,
  };
}

export function workspacePaymentPage(rows) {
  const entries = rows.slice(0, pageSize).map(workspacePaymentRow);
  return { entries, nextBefore: rows.length > pageSize ? entries.at(-1).id : null };
}
