// Public storefront API (prefix /api/storefront). Read-only pages, estimates,
// enquiries, shortlists and the customer's own request status. Prices always
// come from MIS through the shared catalogue; nothing a browser sends is a price.
//
//   GET  /config  /catalogue?…  /products/:id  /cards?ids=
//   POST /estimate            { productUuid, qty, …, extras, delivery }
//   POST /quotations          the same, + { contact?, weddingDate? }  → private PDF link
//   GET  /quotations/:token.pdf
//   POST /enquiries           { name, mobile, … }
//   GET|POST|PATCH|DELETE /shortlists…   (header X-SK-Guest)
//   GET|POST /shared/:token   a family member's view and votes
//   POST /order-status  /order-status/decision   { ref: 'SK-….token' }
import express from 'express';
import { rateLimit, isInternalCall, clientAddress } from '../platform/rateLimit.js';
import { assertSafeDatabase, prefixedDb } from '../utils/collectionPrefix.mjs';
import { guestKey } from '../platform/designStore.js';
import { normalizeMobile } from '../platform/shopCart.js';
import { cardOf, catalogueQuery, countMatching, findProduct, isOpen, productDetail } from '../platform/storefront/view.js';
import { publicSettings } from '../platform/storefront/settings.js';
import { QUICK_QUANTITIES, cartQuote, estimate, extrasFor } from '../platform/storefront/estimate.js';
import { LeadInputError, parseEnquiry, recordEnquiry } from '../platform/storefront/leads.js';
import { QuotationNotFound, byToken, saveQuotation } from '../platform/storefront/quotations.js';
import { quotationPdf } from '../platform/storefront/quotationPdf.js';
import { ListInputError, ListNotFound, createList, myLists, readShared, removeList, renameList, saveItem, shareList, stopSharing, vote } from '../platform/storefront/shortlists.js';
import { JourneyConflict, JourneyError, customerDecision, orderForCustomer, tokenMatches } from '../platform/storefront/journey.js';
import { cleanText } from '../platform/storefront/attributes.js';
import { websiteSummaries } from '../platform/websites.js';
import { isIndexable, servicePage } from '../platform/storefront/servicePages.js';
import shop from '../platform/storefront/shop.json' with { type: 'json' };

export const shopDetails = Object.freeze({
  name: shop.businessName, phone: shop.displayPhone, site: new URL(shop.siteUrl).host,
  address: `${shop.address.streetAddress}, ${shop.address.addressLocality}, ${shop.address.addressRegion} ${shop.address.postalCode}`, hours: 'Monday to Saturday, 10 am to 8 pm',
});

/** Shared by the public and admin routers: a database handle that can only be the website's. */
export const safeDb = (rawDb, env = process.env) => () => {
  const db = rawDb();
  if (!db) throw new Error('Database not connected');
  assertSafeDatabase(db.databaseName, env);
  return prefixedDb(db, env);
};

/** The address of a filtered list; a category has its own page. */
const browseLink = (filter) => {
  const { category, ...rest } = filter || {}, q = new URLSearchParams(rest).toString();
  return (category ? '/shop/' + category : '/catalogue') + (q ? '?' + q : '');
};

export function createStorefrontRouter({ getDb: rawDb, catalog, quote, newId, whatsappNumber = async () => '', onLead = () => {}, onDecision = () => {}, limits = {}, env = process.env }) {
  const router = express.Router();
  const getDb = safeDb(rawDb, env);
  const limit = (max, windowMs = 60_000) => rateLimit({ windowMs, max, key: clientAddress, skip: isInternalCall });
  router.use(limit(limits.read ?? 240));
  router.use(express.json({ limit: '64kb' }));

  const wrap = (fn) => (req, res) => Promise.resolve().then(() => fn(req, res)).catch((error) => {
    if (res.headersSent) return res.destroy();
    res.set('Cache-Control', 'no-store');
    if (error instanceof LeadInputError || error instanceof ListInputError || error instanceof JourneyError) return res.status(422).json({ message: error.message });
    if (error instanceof ListNotFound || error instanceof QuotationNotFound) return res.status(404).json({ message: error.message });
    if (error instanceof JourneyConflict) return res.status(409).json({ message: error.message });
    console.error('Storefront error:', error?.name || 'Error', error?.codeName || error?.code || '', String(error?.message || '').slice(0, 200));
    return res.status(503).set('Retry-After', '20').json({ message: 'This is taking longer than usual. Please try again in a moment.' });
  });
  const pages = (_req, res, next) => { res.set('Cache-Control', 'public, max-age=30, stale-while-revalidate=300'); next(); };
  const personal = (_req, res, next) => { res.set('Cache-Control', 'private, no-store'); next(); };
  const shopState = async (stale) => (await catalog({ stale })).storefront;

  // ---- pages ---------------------------------------------------------------------
  const configOf = async (settings) => ({ ...publicSettings(settings), whatsapp: settings.whatsapp || await whatsappNumber() || shop.phone.replace(/\D/g, '') });
  router.get('/config', pages, wrap(async (_req, res) => res.json(await configOf((await shopState(true)).settings))));
  router.get('/verification', pages, wrap(async (_req, res) => res.json({ google: (await shopState(true)).settings.analytics.searchConsole || '' })));
  router.get('/catalogue', pages, wrap(async (req, res) => {
    const state = await shopState(true);
    res.json({ ...catalogueQuery(state.view, req.query), config: await configOf(state.settings) });
  }));
  const pageLink = (p) => ({ slug: p.slug, url: '/' + p.slug, label: p.label, blurb: p.blurb, group: p.group, icon: p.icon || '' });
  router.get('/pages/:slug', pages, wrap(async (req, res) => {
    const page = servicePage(req.params.slug);
    if (!page) return res.status(404).json({ message: 'Page not found.' });
    const { view, settings } = await shopState(true), count = (f) => countMatching(view, f);
    const matching = page.filter ? catalogueQuery(view, page.filter, { limit: 12 }) : null;
    const shown = matching?.total ? matching : page.fallback ? catalogueQuery(view, page.fallback, { limit: 12 }) : matching;
    const browse = page.filter && (matching.total ? page.filter : page.fallback || page.filter);
    return res.json({
      page: { ...page, related: page.related.map(servicePage).filter(Boolean).map(pageLink) }, indexable: isIndexable(page, count),
      products: shown?.items || [], total: shown?.total || 0, exact: Boolean(matching?.total), browseUrl: browseLink(browse),
      priceRange: page.showPrices ? matching?.priceRange || null : null, config: await configOf(settings), categories: view.categories,
    });
  }));
  router.get('/packages', pages, wrap(async (_req, res) => {
    const state = await shopState(true);
    res.json({ packages: state.settings.packages.filter((p) => p.active), config: await configOf(state.settings), categories: state.view.categories });
  }));
  router.get('/locations', pages, wrap(async (_req, res) => res.json({ locations: (await shopState(true)).settings.locations.filter((l) => l.active) })));
  router.get('/cards', pages, wrap(async (req, res) => {
    const { view } = await shopState(true);
    const ids = String(req.query.ids || '').split(',').slice(0, 100);
    const cards = ids.map((id) => view.byUuid.get(id)).filter(isOpen);
    res.json({ cards: cards.map((i) => ({ ...cardOf(i), ...(req.query.specs === '1' ? { specs: productDetail(view, i).specs } : {}) })) });
  }));
  router.get('/products/:id', pages, wrap(async (req, res) => {
    const state = await shopState(true), item = findProduct(state.view, req.params.id);
    if (!item) return res.status(404).json({ message: 'Product not found.' });
    if (!isOpen(item)) return res.status(410).json({ message: 'This product is no longer available.', category: item.category });
    if (item.duplicateOf) return res.json({ redirect: state.view.byUuid.get(item.duplicateOf).url });
    if (item.slug !== req.params.id) return res.json({ redirect: item.url });
    const product = state.products.get(item.productUuid);
    return res.json({
      product: { ...productDetail(state.view, item), extras: extrasFor(product, state.settings), delivery: state.settings.delivery, quantities: QUICK_QUANTITIES, options: product.options || [], misKind: product.kind },
      config: await configOf(state.settings), categories: state.view.categories,
    });
  }));

  // ---- estimates and quotations ------------------------------------------------------
  const work = async (body) => {
    const state = await shopState(false), item = state.view.byUuid.get(String(body?.productUuid || ''));
    if (!isOpen(item)) return { status: 404, message: 'This product is not available.' };
    if (item.availability === 'out_of_stock') return { status: 409, message: 'This card is out of stock. Ask us for a similar one.' };
    if (Number(body.qty) < item.minQty) return { status: 422, message: `The smallest quantity for this product is ${item.minQty}.` };
    const result = estimate(state.products.get(item.productUuid), body, { settings: state.settings, quote });
    if (result.error) return { status: result.priceOnRequest ? 409 : 422, message: result.error, priceOnRequest: result.priceOnRequest };
    return { result, item, state };
  };
  router.post('/estimate', limit(limits.estimate ?? 90), personal, wrap(async (req, res) => {
    const out = await work(req.body);
    if (!out.result) return res.status(out.status).json({ message: out.message, priceOnRequest: Boolean(out.priceOnRequest) });
    return res.json({ estimate: out.result });
  }));
  router.post('/quotations', limit(limits.quotation ?? 12, 10 * 60_000), personal, wrap(async (req, res) => {
    const out = await work(req.body);
    if (!out.result) return res.status(out.status).json({ message: out.message });
    const mobile = normalizeMobile(req.body.contact?.mobile), name = cleanText(req.body.contact?.name, 80);
    const contact = name || mobile ? { name, mobile: mobile || '', city: cleanText(req.body.contact?.city, 60) } : null;
    const { row, token } = await saveQuotation(getDb(), { product: out.item, estimate: out.result, contact, weddingDate: /^\d{4}-\d\d-\d\d$/.test(req.body.weddingDate || '') ? req.body.weddingDate : '' });
    return res.status(201).json({ number: row.quotationNumber, pdf: `/quotation/${token}`, validUntil: row.validUntil, estimate: out.result });
  }));
  router.get('/quotations/:token.pdf', limit(limits.pdf ?? 30), wrap(async (req, res) => {
    const row = await byToken(getDb(), req.params.token);
    const pdf = await quotationPdf(row, shopDetails);
    res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="SANJU-SK-${row.quotationNumber}.pdf"`, 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow' }).send(pdf);
  }));

  // ---- enquiries ---------------------------------------------------------------------
  router.post('/enquiries', limit(limits.enquiry ?? 8, 10 * 60_000), personal, wrap(async (req, res) => {
    // A box people cannot see. Only a form-filling robot writes in it.
    if (cleanText(req.body?.website, 10)) return res.status(201).json({ saved: true });
    const e = parseEnquiry(req.body), { view, products, settings } = await shopState(false);
    const items = e.productIds.map((id) => view.byUuid.get(id)).filter(isOpen);
    let estimatePaise = null;
    if (items.length === 1 && req.body.options && e.quantity) {
      const r = estimate(products.get(items[0].productUuid), { ...req.body.options, qty: e.quantity }, { settings, quote });
      estimatePaise = r.error ? null : r.totalPaise;
    }
    const { lead, created, replayed } = await recordEnquiry(getDb(), e, { products: items, estimatePaise });
    if (!replayed) void Promise.resolve().then(() => onLead(lead)).catch(() => {});
    return res.status(created ? 201 : 200).json({ saved: true, estimatePaise });
  }));

  // ---- shortlists --------------------------------------------------------------------
  const guest = (req, res, next) => { req.guest = guestKey(req.get('x-sk-guest')); if (!req.guest) return res.status(401).json({ message: 'Start a browser session first.' }); return next(); };
  const write = limit(limits.write ?? 90);
  const cardsFor = async (ids) => { const { view } = await shopState(true); return Object.fromEntries(ids.map((id) => [id, view.byUuid.get(id)]).filter(([, i]) => isOpen(i)).map(([id, i]) => [id, cardOf(i)])); };
  const withCards = async (lists) => ({ lists, cards: await cardsFor([...new Set(lists.flatMap((l) => l.items))]) });
  router.get('/shortlists', personal, guest, wrap(async (req, res) => res.json(await withCards(await myLists(getDb(), req.guest)))));
  router.post('/shortlists', write, personal, guest, wrap(async (req, res) => res.status(201).json(await createList(getDb(), { guest: req.guest, name: req.body?.name }))));
  router.post('/shortlists/save', write, personal, guest, wrap(async (req, res) => {
    const { view } = await shopState(true);
    res.json({ list: await saveItem(getDb(), { guest: req.guest, listUuid: req.body?.list || '', productUuid: String(req.body?.product || ''), saved: req.body?.saved !== false, known: (id) => isOpen(view.byUuid.get(id)) }) });
  }));
  router.patch('/shortlists/:id', write, personal, guest, wrap(async (req, res) => res.json(await renameList(getDb(), { guest: req.guest, listUuid: req.params.id, name: req.body?.name }))));
  router.delete('/shortlists/:id', write, personal, guest, wrap(async (req, res) => { await removeList(getDb(), { guest: req.guest, listUuid: req.params.id }); res.status(204).end(); }));
  router.post('/shortlists/:id/share', write, personal, guest, wrap(async (req, res) => { const { token } = await shareList(getDb(), { guest: req.guest, listUuid: req.params.id }); res.json({ link: '/shared-shortlist#' + token }); }));
  router.delete('/shortlists/:id/share', write, personal, guest, wrap(async (req, res) => { await stopSharing(getDb(), { guest: req.guest, listUuid: req.params.id }); res.status(204).end(); }));
  // The token travels in a header so it never lands in an access log.
  router.get('/shared', personal, guest, wrap(async (req, res) => { const s = await readShared(getDb(), { token: req.get('x-sk-share'), voter: req.guest }); res.json({ ...s, cards: await cardsFor(s.items) }); }));
  router.post('/shared/votes', write, personal, guest, wrap(async (req, res) => res.json({ votes: await vote(getDb(), { token: req.get('x-sk-share'), voter: req.guest, name: req.body?.name, productUuid: String(req.body?.product || ''), choice: String(req.body?.choice ?? '') }) })));

  // ---- the customer's own request --------------------------------------------------------
  const orderByRef = async (ref) => {
    const [, orderNumber, token] = /^(SK-[A-Z0-9-]{6,24})\.([A-Za-z0-9_-]{32})$/.exec(String(ref ?? '')) || [];
    const order = orderNumber ? await getDb().collection('cart_orders').findOne({ orderNumber }) : null;
    // The same answer for a wrong number and a wrong key.
    if (!order || !tokenMatches(order.orderUuid, token, env)) throw new QuotationNotFound('This link is not valid. Open it again from the message or page where you got it.');
    return order;
  };
  const guess = limit(limits.status ?? 30);
  // Wedding websites on the order: live or not, and Edit only in the browser that made them.
  const forCustomer = async (req, order) => {
    const ids = (order.lines || []).map((l) => l.website?.invitationId).filter(Boolean), out = orderForCustomer(order);
    if (!ids.length) return out;
    const sites = await websiteSummaries(getDb(), ids, { newId, cookies: req.get('cookie') });
    return { ...out, websites: ids.map((id) => sites.get(id)).filter(Boolean).map(({ names, state, url, editUrl }) => ({ names, state, url, editUrl })) };
  };
  router.post('/order-status', guess, personal, wrap(async (req, res) => res.json(await forCustomer(req, await orderByRef(req.body?.ref)))));
  router.post('/order-status/decision', guess, personal, wrap(async (req, res) => {
    const order = await orderByRef(req.body?.ref);
    await customerDecision(getDb(), order, req.body);
    const now = await orderByRef(req.body.ref);
    void Promise.resolve().then(() => onDecision(now)).catch(() => {});
    res.json(await forCustomer(req, now));
  }));

  /** The cart's price engine: MIS price plus the extras chosen on the product page. */
  router.cartQuote = (product, input) => {
    const settings = catalog.settings?.();
    return settings ? cartQuote(product, input, { settings, quote }) : quote(product, input);
  };
  return router;
}
