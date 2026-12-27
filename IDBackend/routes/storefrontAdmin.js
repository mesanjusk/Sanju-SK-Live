// Staff side of the storefront (prefix /api/workspace/storefront): shop front
// settings, product details, photos, price check, leads, quotations, marketing.
// Every route checks the account's permission on the server.
import express from 'express';
import { randomUUID } from 'node:crypto';
import { can } from '../platform/permissions.js';
import { ATTRIBUTES, cleanText } from '../platform/storefront/attributes.js';
import { STATES } from '../platform/storefront/quality.js';
import { IMAGE_ROLES, MerchError, isProductUuid, matchFileName, parseMerch, recentBatches, resolveImages, saveMerch, undoMerch } from '../platform/storefront/merchandising.js';
import { REVIEW_LABELS, priceReportCsv, sourcePrice, weddingDisplayPrice } from '../platform/storefront/priceCheck.js';
import { PACKAGE_ADDONS, SettingsConflict, SettingsError, readSettings, restoreSettings, saveSettings, settingsHistory } from '../platform/storefront/settings.js';
import { LEAD_STAGES, LeadConflict, LeadInputError, LeadNotFound, createManualLead, listLeads, updateLead } from '../platform/storefront/leads.js';
import { QuotationError, QuotationNotFound, approveQuotation, listQuotations, renewLink } from '../platform/storefront/quotations.js';
import { marketingCsv, marketingReport } from '../platform/storefront/marketing.js';
import { canManageOrderFinance } from '../utils/workspaceAccess.js';
import { checkData } from '../platform/dataCheck.js';
import { safeDb } from './storefront.js';

class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }
const PAGE = 50;

export function createStorefrontAdminRouter({ verify, getDb: rawDb, catalog, refresh, newId, staff = async () => [], env = process.env }) {
  const router = express.Router();
  const getDb = safeDb(rawDb, env);
  router.use((_req, res, next) => { res.set('Cache-Control', 'private, no-store'); next(); });
  router.use(express.json({ limit: '1mb' }));
  const allow = (test) => (req, res, next) => verify(req, res, () => (test(req.user) ? next() : res.status(403).json({ message: 'Your account does not have access to this.' })));
  const has = (permission) => allow((u) => can(u, permission));
  const leadsAccess = allow((u) => u.role === 'admin' || u.permissions?.canManageLeads === true || ['manager', 'sales'].includes(u.role) && u.permissions?.canManageLeads !== false);
  const actor = (req) => cleanText(req.user?.username, 150) || 'Staff';
  const wrap = (fn) => (req, res) => Promise.resolve().then(() => fn(req, res)).catch((error) => {
    const status = error instanceof HttpError ? error.status : error instanceof SettingsConflict || error instanceof LeadConflict ? 409
      : error instanceof LeadNotFound || error instanceof QuotationNotFound ? 404 : [SettingsError, MerchError, LeadInputError, QuotationError].some((E) => error instanceof E) ? 422 : 0;
    if (status) return res.status(status).json({ message: error.message });
    console.error('Storefront admin error:', error?.name || 'Error', error?.codeName || error?.code || '', String(error?.message || '').slice(0, 200));
    return res.status(503).json({ message: 'Not available right now. Nothing was changed. Try again.' });
  });
  const state = async () => (await catalog()).storefront;
  const csv = (res, name, body) => res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${name}"` }).send(body);

  // ---- settings ---------------------------------------------------------------------
  router.get('/settings', has('settings.manage'), wrap(async (_req, res) => {
    const db = getDb(), [settings, history] = await Promise.all([readSettings(db), settingsHistory(db)]);
    const cat = await catalog();
    res.json({ settings, history, addons: PACKAGE_ADDONS,
      misCategories: cat.categories.map((c) => ({ id: c.categoryId, name: c.name, count: c.productCount, shownAs: cat.storefront.view.misCategoryOf(c.categoryId).name })) });
  }));
  router.put('/settings', has('settings.manage'), wrap(async (req, res) => { const settings = await saveSettings(getDb(), { input: req.body?.settings, revision: req.body?.revision, actor: actor(req) }); refresh(); res.json({ settings }); }));
  router.post('/settings/restore', has('settings.manage'), wrap(async (req, res) => { const settings = await restoreSettings(getDb(), { to: req.body?.to, revision: req.body?.revision, actor: actor(req) }); refresh(); res.json({ settings }); }));

  // Repeated and broken records. Reads only.
  router.get('/data-check', has('settings.manage'), wrap(async (_req, res) => res.json(await checkData(getDb(), (await state()).view.items))));

  // ---- products ---------------------------------------------------------------------
  const row = (i, merch) => ({
    id: i.productUuid, name: i.name, misName: i.misTitle, code: i.codeLabel, kind: i.kind, category: i.category.name, categorySlug: i.category.slug, image: i.images[0]?.url || '', photos: i.images.length, price: i.price, url: i.url,
    state: i.quality.state, problems: i.quality.problems, listed: i.quality.listed, featured: i.featured, attributes: i.attributes, duplicateOf: i.duplicateOf, visibility: merch.get(i.productUuid)?.visibility || 'auto', availability: i.availability,
  });
  router.get('/products', has('products.view'), wrap(async (req, res) => {
    const { view, merch } = await state(), q = cleanText(req.query.q, 60).toLowerCase();
    const found = view.items.filter((i) => (!q || i.text.includes(q)) && (!req.query.category || i.category.slug === req.query.category));
    const counts = Object.fromEntries(Object.keys(STATES).map((k) => [k, 0]));
    found.forEach((i) => { counts[i.quality.state] += 1; });
    const noPhoto = found.filter((i) => !i.quality.hasPhoto).length;
    const rows = found.filter((i) => (!req.query.state || i.quality.state === req.query.state) && (req.query.photo !== 'none' || !i.quality.hasPhoto));
    const page = Math.max(1, Number(req.query.page) || 1);
    res.json({ products: rows.slice((page - 1) * PAGE, page * PAGE).map((i) => row(i, merch)), ids: rows.map((i) => i.productUuid), total: rows.length, page, pages: Math.max(1, Math.ceil(rows.length / PAGE)), counts, noPhoto, all: view.items.length,
      labels: STATES, attributes: ATTRIBUTES, categories: view.categories });
  }));
  const known = async (ids) => { const { view } = await state(); const list = [...new Set((Array.isArray(ids) ? ids : []).map(String))]; if (!list.length || list.length > 2000 || list.some((id) => !isProductUuid(id) || !view.byUuid.has(id))) throw new HttpError(422, 'Choose products from the list.'); return list; };
  const mayPublish = (req, set) => { if (['visibility'].some((k) => k in set) && !can(req.user, 'products.publish')) throw new HttpError(403, 'Your account cannot publish or hide products.'); };
  router.get('/products/:id', has('products.view'), wrap(async (req, res) => {
    const { view, merch } = await state(), item = view.byUuid.get(req.params.id);
    if (!item) throw new HttpError(404, 'Product not found.');
    const { _id, ...details } = merch.get(item.productUuid) || {};
    res.json({ product: { ...row(item, merch), images: item.images, description: item.description, minQty: item.minQty }, details, attributes: ATTRIBUTES, roles: IMAGE_ROLES });
  }));
  router.put('/products/:id', has('products.edit'), wrap(async (req, res) => {
    const [id] = await known([req.params.id]), set = parseMerch(req.body); mayPublish(req, set);
    await saveMerch(getDb(), [id], set, { actor: actor(req), batch: randomUUID() }); refresh();
    const { view, merch } = await state(); res.json({ product: row(view.byUuid.get(id), merch) });
  }));
  /** One change for many products. `mergeAttributes` adds tags instead of replacing them. */
  router.post('/products/bulk', has('products.edit'), wrap(async (req, res) => {
    const ids = await known(req.body?.ids), set = parseMerch(req.body?.change); mayPublish(req, set);
    const batch = randomUUID(), changed = await saveMerch(getDb(), ids, { ...set, mergeAttributes: true }, { actor: actor(req), batch });
    refresh(); res.json({ changed, batch });
  }));
  router.get('/batches', has('products.view'), wrap(async (_req, res) => res.json({ batches: await recentBatches(getDb()) })));
  router.post('/batches/:id/undo', has('products.edit'), wrap(async (req, res) => { const restored = await undoMerch(getDb(), req.params.id, { actor: actor(req) }); refresh(); res.json({ restored }); }));

  // ---- photos -----------------------------------------------------------------------
  router.put('/products/:id/images', has('products.edit'), wrap(async (req, res) => {
    const [id] = await known([req.params.id]), images = await resolveImages(getDb(), req.body?.images);
    await saveMerch(getDb(), [id], { images }, { actor: actor(req), batch: randomUUID() }); refresh();
    const { view } = await state(); res.json({ images: view.byUuid.get(id).images });
  }));
  /** Which card each file belongs to, before anything is uploaded. */
  router.post('/photos/match', has('products.edit'), wrap(async (req, res) => {
    const { view } = await state(), codes = view.items.filter((i) => i.code && !i.baseUuid).map(({ productUuid, code, brand, codeLabel }) => ({ productUuid, code, brand, codeLabel }));
    const names = (Array.isArray(req.body?.names) ? req.body.names : []).slice(0, 500).map((n) => cleanText(n, 200));
    res.json({ matches: names.map((name) => ({ name, match: matchFileName(name, codes) })) });
  }));
  /** Add uploaded library photos to their cards. Existing photos stay. */
  router.post('/photos/assign', has('products.edit'), wrap(async (req, res) => {
    const list = (Array.isArray(req.body?.photos) ? req.body.photos : []).slice(0, 500);
    if (!list.length) throw new HttpError(422, 'Choose photos first.');
    const ids = await known(list.map((p) => p?.product)), db = getDb();
    const added = new Map();
    for (const id of ids) added.set(id, await resolveImages(db, list.filter((p) => p.product === id)));
    const batch = randomUUID();
    const changed = await saveMerch(db, ids, (old, id) => { const keep = old.images || [], fresh = added.get(id).filter((n) => !keep.some((k) => k.assetUuid === n.assetUuid)); return fresh.length ? { images: [...keep, ...fresh].slice(0, 12) } : null; }, { actor: actor(req), batch });
    refresh(); res.json({ changed, batch });
  }));

  // ---- price check --------------------------------------------------------------------
  const priceRows = async (onlyIssues) => {
    const { priceRows: rows, view } = await state();
    return rows.map((r) => ({ ...r, url: view.byUuid.get(r.productUuid)?.url, statusLabel: REVIEW_LABELS[r.state], shownNow: view.byUuid.get(r.productUuid)?.price ?? null, canCorrect: r.kind === 'wedding_card' }))
      .filter((r) => !onlyIssues || (r.issue && r.issue !== 'missing') || !['ok'].includes(r.state));
  };
  router.get('/prices', has('products.edit'), wrap(async (req, res) => {
    const all = await priceRows(false), rows = req.query.all === '1' ? all : await priceRows(true);
    res.json({ rows, checked: all.length, missing: all.filter((r) => r.issue === 'missing').length, waiting: all.filter((r) => ['waiting', 'proposed'].includes(r.state)).length, canApprove: req.user.role === 'admin', hold: (await state()).settings.policy.holdSuspiciousPrices });
  }));
  router.get('/prices.csv', has('products.edit'), wrap(async (_req, res) => csv(res, 'price-check.csv', priceReportCsv(await priceRows(false)))));
  /** decision: confirmed (MIS is right) | corrected (use this price until MIS is fixed) | proposed | reopened */
  router.post('/prices/:id', has('products.edit'), wrap(async (req, res) => {
    const { priceRows: rows, source } = await state(), r = rows.find((x) => x.productUuid === req.params.id), decision = req.body?.decision;
    if (!r) throw new HttpError(404, 'Product not found.');
    if (!['confirmed', 'corrected', 'proposed', 'reopened'].includes(decision)) throw new HttpError(422, 'Choose a decision.');
    if (decision !== 'proposed' && req.user.role !== 'admin') throw new HttpError(403, 'Only an administrator can approve a price. You can propose a correction.');
    if (req.body.fingerprint !== r.fingerprint) throw new HttpError(409, 'The MIS price has changed since this list was loaded. Reload and check again.');
    const note = cleanText(req.body.note, 300), at = new Date(), by = actor(req);
    let correctedSource = null;
    if (['corrected', 'proposed'].includes(decision)) {
      if (r.kind !== 'wedding_card') throw new HttpError(422, 'Correct this price in MIS. The website will pick it up within a minute.');
      correctedSource = Math.round(Number(req.body.correctedSource) * 100) / 100;
      if (!(correctedSource > 0 && correctedSource <= 100000)) throw new HttpError(422, 'Enter the correct MIS price for one card.');
    }
    const product = source.get(r.productUuid);
    const entry = { decision, sourcePrice: sourcePrice(product).price, correctedSource, websitePrice: correctedSource ? weddingDisplayPrice(product._source.variant, correctedSource) : product.startingPrice, note, by, at };
    await getDb().collection('price_reviews').updateOne({ productUuid: r.productUuid }, { $set: { productUuid: r.productUuid, fingerprint: r.fingerprint, decision: decision === 'reopened' ? '' : decision, correctedSource, note, by, at }, $push: { history: { $each: [entry], $slice: -50 } } }, { upsert: true });
    refresh();
    res.json({ row: (await priceRows(false)).find((x) => x.productUuid === r.productUuid) });
  }));

  // ---- leads --------------------------------------------------------------------------
  const staffList = async () => (await staff()).map((u) => ({ id: String(u._id), name: u.User_name }));
  router.post('/leads/list', leadsAccess, wrap(async (req, res) => res.json({ ...await listLeads(getDb(), { ...(req.body || {}), newId }), stages: LEAD_STAGES, staff: await staffList() })));
  router.post('/leads', leadsAccess, wrap(async (req, res) => res.status(201).json(await createManualLead(getDb(), req.body, { actor: actor(req) }))));
  router.patch('/leads/:id', leadsAccess, wrap(async (req, res) => res.json(await updateLead(getDb(), req.params.id, req.body || {}, { actor: actor(req), newId, staffName: async (id) => (await staffList()).find((s) => s.id === id)?.name }))));

  // ---- quotations -----------------------------------------------------------------------
  const finance = allow(canManageOrderFinance);
  router.post('/quotations/list', finance, wrap(async (req, res) => res.json(await listQuotations(getDb(), req.body || {}))));
  router.post('/quotations/:id/approve', finance, wrap(async (req, res) => res.json(await approveQuotation(getDb(), req.params.id, req.body || {}, { actor: actor(req) }))));
  router.post('/quotations/:id/link', finance, wrap(async (req, res) => res.json({ link: '/quotation/' + await renewLink(getDb(), req.params.id) })));

  // ---- marketing -------------------------------------------------------------------------
  const report = async (req) => marketingReport(getDb(), await state(), req.query, { finance: canManageOrderFinance(req.user) });
  router.get('/marketing', has('reports.view'), wrap(async (req, res) => res.json(await report(req))));
  router.get('/marketing.csv', has('reports.view'), wrap(async (req, res) => { const r = await report(req); csv(res, `marketing-${r.range.from}-to-${r.range.to}.csv`, marketingCsv(r)); }));
  return router;
}
