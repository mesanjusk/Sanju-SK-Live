// Marketing numbers for a date range. Visits and clicks come from customers
// who allowed analytics; enquiries, orders and money come from saved records,
// so those are complete whatever people chose.
import { journeyOf, isConfirmed } from './journey.js';
import { toCsv } from './priceCheck.js';

const TZ = 'Asia/Kolkata', DAY = 864e5;
export const EVENT_LABELS = Object.freeze({
  pageview: 'Pages viewed', category_view: 'Categories viewed', product_view: 'Products viewed', search: 'Searches', search_empty: 'Searches with no result', filter_use: 'Filters used',
  favorite_save: 'Cards shortlisted', product_share: 'Products shared', whatsapp_click: 'WhatsApp taps', quote_request: 'Quotations requested', sample_request: 'Samples requested', estimate_view: 'Estimates made',
  personalise_start: 'Personalising started', personalise_done: 'Personalising finished', cart_add: 'Added to cart', checkout_start: 'Cart details opened', enquiry_submit: 'Enquiries sent',
});

/** 'YYYY-MM-DD' India dates to a UTC range; the last day is included. At most a year. */
export function dateRange({ from, to }, now = new Date()) {
  const today = new Date(now.getTime() + 330 * 60000).toISOString().slice(0, 10);
  const ok = (v) => /^\d{4}-\d\d-\d\d$/.test(v || '') && !Number.isNaN(Date.parse(v));
  let end = ok(to) && to <= today ? to : today, start = ok(from) ? from : new Date(Date.parse(end) - 29 * DAY).toISOString().slice(0, 10);
  if (start > end) [start, end] = [end, start > today ? today : start];
  if (Date.parse(end) - Date.parse(start) > 365 * DAY) start = new Date(Date.parse(end) - 365 * DAY).toISOString().slice(0, 10);
  return { from: start, to: end, since: new Date(start + 'T00:00:00+05:30'), until: new Date(new Date(end + 'T00:00:00+05:30').getTime() + DAY) };
}

export async function marketingReport(db, state, rangeInput, { finance = true } = {}) {
  const range = dateRange(rangeInput), when = { createdAt: { $gte: range.since, $lt: range.until } }, max = { maxTimeMS: 8000 };
  const visits = db.collection('visitors');
  const top = (match, field, n = 15) => visits.aggregate([{ $match: { ...when, ...match, [field]: { $nin: ['', null] } } }, { $group: { _id: '$' + field, n: { $sum: 1 }, v: { $addToSet: '$visitorId' } } }, { $project: { n: 1, v: { $size: '$v' } } }, { $sort: { n: -1 } }, { $limit: n }], max).toArray();
  const [events, visitors, daily, products, saves, sources, campaigns, searches, empty, leads, orders, paid, custom] = await Promise.all([
    visits.aggregate([{ $match: when }, { $group: { _id: '$event', n: { $sum: 1 } } }], max).toArray(),
    visits.aggregate([{ $match: { ...when, event: 'pageview' } }, { $group: { _id: '$visitorId' } }, { $count: 'n' }], max).toArray(),
    visits.aggregate([{ $match: { ...when, event: 'pageview' } }, { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: TZ } }, views: { $sum: 1 }, v: { $addToSet: '$visitorId' } } }, { $project: { views: 1, visitors: { $size: '$v' } } }, { $sort: { _id: 1 } }], max).toArray(),
    top({ event: 'product_view' }, 'productId'), top({ event: 'favorite_save' }, 'productId'),
    top({ event: 'pageview' }, 'source', 12), top({ event: 'pageview' }, 'campaign', 12), top({ event: 'search' }, 'keyword', 20), top({ event: 'search_empty' }, 'keyword', 20),
    db.collection('leads').aggregate([{ $match: when }, { $project: { stage: 1, status: 1, source: 1, attribution: 1, updatedAt: 1, assignedTo: 1 } }, { $limit: 20000 }], max).toArray(),
    db.collection('cart_orders').find({ ...when }, { ...max, projection: { stage: 1, journey: 1, finalPaise: 1, estimate: 1, payments: 1, 'customer.mobile': 1, customerUuid: 1, createdAt: 1 } }).limit(20000).toArray(),
    db.collection('cart_orders').aggregate([{ $unwind: '$payments' }, { $match: { 'payments.at': { $gte: range.since, $lt: range.until }, stage: { $ne: 'cancelled' } } }, { $group: { _id: null, paise: { $sum: '$payments.paise' }, n: { $sum: 1 } } }], max).toArray(),
    db.collection('commerceorders').aggregate([{ $match: { status: 'paid', paidAt: { $gte: range.since, $lt: range.until } } }, { $group: { _id: null, paise: { $sum: '$amountPaise' }, back: { $sum: { $ifNull: ['$refundedPaise', 0] } }, n: { $sum: 1 } } }], max).toArray(),
  ]);
  const count = Object.fromEntries(events.map((e) => [e._id, e.n]));
  const name = (id) => state.view.byUuid.get(id)?.name || 'Removed product';
  const live = orders.filter((o) => o.stage !== 'cancelled'), confirmed = live.filter(isConfirmed);
  const stage = (l) => l.stage || { qualified: 'interested', closed: 'converted' }[l.status] || l.status || 'new';
  const qualified = leads.filter((l) => !['new', 'contacted', 'lost'].includes(stage(l)));
  const value = confirmed.reduce((n, o) => n + (o.finalPaise || 0), 0);
  const phones = [...new Set(confirmed.map((o) => o.customer?.mobile).filter(Boolean))];
  const repeat = phones.length ? await db.collection('cart_orders').aggregate([{ $match: { 'customer.mobile': { $in: phones }, stage: { $ne: 'cancelled' }, journey: { $in: ['order_confirmed', 'payment_received', 'in_production'] } } }, { $group: { _id: '$customer.mobile', n: { $sum: 1 } } }, { $match: { n: { $gt: 1 } } }, { $count: 'n' }], max).toArray() : [];
  const quiet = new Date(Date.now() - 3 * DAY);
  const abandoned = leads.filter((l) => ['new', 'contacted'].includes(stage(l)) && l.updatedAt < quiet).length;
  const nVisitors = visitors[0]?.n || 0, revenue = (paid[0]?.paise || 0) + (custom[0]?.paise || 0) - (custom[0]?.back || 0);
  const bySource = new Map();
  for (const l of leads) { const s = l.attribution?.source || (l.source === 'whatsapp' ? 'whatsapp' : 'direct'); bySource.set(s, (bySource.get(s) || 0) + 1); }
  const wedding = state.view.items.filter((i) => i.kind === 'wedding_card');
  return {
    range: { from: range.from, to: range.to },
    totals: {
      visitors: nVisitors, productViews: count.product_view || 0, whatsappTaps: count.whatsapp_click || 0, enquiries: leads.length, qualified: qualified.length, requests: live.length, orders: confirmed.length, abandoned,
      // Enquiries are complete but visitors are only those who agreed to analytics, so this can read high.
      conversion: nVisitors ? Math.round((leads.length / nVisitors) * 1000) / 10 : null, repeatCustomers: repeat[0]?.n || 0,
      ...(finance ? { revenuePaise: revenue, orderValuePaise: value, averageOrderPaise: confirmed.length ? Math.round(value / confirmed.length) : null } : {}),
    },
    events: Object.entries(EVENT_LABELS).map(([key, label]) => ({ key, label, count: count[key] || 0 })),
    daily: daily.map((d) => ({ date: d._id, views: d.views, visitors: d.visitors })),
    topViewed: products.map((r) => ({ id: r._id, name: name(r._id), count: r.n, people: r.v })), topSaved: saves.map((r) => ({ id: r._id, name: name(r._id), count: r.n, people: r.v })),
    sources: sources.map((r) => ({ name: r._id, views: r.n, visitors: r.v, enquiries: bySource.get(r._id) || 0 })), campaigns: campaigns.map((r) => ({ name: r._id, views: r.n, visitors: r.v, enquiries: leads.filter((l) => l.attribution?.campaign === r._id).length })),
    searches: searches.map((r) => ({ term: r._id, count: r.n })), emptySearches: empty.map((r) => ({ term: r._id, count: r.n })),
    catalogue: { products: state.view.items.length, withoutPhoto: state.view.items.filter((i) => !i.quality.hasPhoto).length, weddingWithoutPhoto: wedding.filter((i) => !i.quality.hasPhoto).length, suspiciousPrices: state.priceRows.filter((r) => ['waiting', 'proposed'].includes(r.state)).length },
  };
}

export function marketingCsv(r) {
  const rupees = (p) => (p == null ? '' : (p / 100).toFixed(2)), t = r.totals;
  const rows = [['Period', 'From', r.range.from], ['Period', 'To', r.range.to],
    ['Totals', 'Visitors who allowed analytics', t.visitors], ['Totals', 'Product views', t.productViews], ['Totals', 'WhatsApp taps', t.whatsappTaps], ['Totals', 'Enquiries', t.enquiries], ['Totals', 'Qualified leads', t.qualified],
    ['Totals', 'Price requests from cart', t.requests], ['Totals', 'Confirmed orders', t.orders], ['Totals', 'Enquiries without a reply for 3 days', t.abandoned], ['Totals', 'Repeat customers', t.repeatCustomers],
    ...('revenuePaise' in t ? [['Totals', 'Money received (₹)', rupees(t.revenuePaise)], ['Totals', 'Value of confirmed orders (₹)', rupees(t.orderValuePaise)], ['Totals', 'Average order (₹)', rupees(t.averageOrderPaise)]] : []),
    ...r.events.map((e) => ['Activity', e.label, e.count]), ...r.daily.map((d) => ['Visitors by day', d.date, d.visitors]), ...r.topViewed.map((p) => ['Most viewed', p.name, p.count]), ...r.topSaved.map((p) => ['Most shortlisted', p.name, p.count]),
    ...r.sources.map((s) => ['Visitors by source', s.name, s.visitors]), ...r.sources.map((s) => ['Enquiries by source', s.name, s.enquiries]), ...r.campaigns.map((s) => ['Visitors by campaign', s.name, s.visitors]), ...r.searches.map((s) => ['Search', s.term, s.count]), ...r.emptySearches.map((s) => ['Search with no result', s.term, s.count])];
  return toCsv(['Section', 'Item', 'Value'], rows);
}
