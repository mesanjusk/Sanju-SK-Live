// HTTP API for the platform core, mounted at /api/platform.
//
// Staff endpoints authenticate with the existing workspace bearer session and
// check granular permissions on the server. Customer endpoints use a guest
// token (header X-SK-Guest) that only opens that browser's own drafts.

import express from 'express';
import { PERMISSIONS, ROLES, can, effectivePermissions } from './permissions.js';
import { platformCounts } from './collections.js';
import { DesignInputError, customerFields } from './designDocument.js';
import {
  Conflict, Forbidden, NotFound, createDesign, createTemplate, customerEdit, getDesign, guestKey, isUuid,
  issueGuestToken, listDesigns, orderModeOf, setTemplateOrderMode, listRevisions, listTemplates, publishTemplate, publishedTemplateFor, renameDesign,
  restoreRevision, saveRevision, startPersonalization, templateForDesign,
} from './designStore.js';
import { ImpositionError, autoGrid, cropMarks, duplexBack, packMixed, sequence } from './imposition.js';
import { EXPORT_FORMATS, PrintInputError, STANDARD_DPI, effectiveDpi, outputPixels, renderStrategy, resolutionCheck } from './printMath.js';
import { OrderInputError, createPlatformOrder, whatsappOrderText } from './orders.js';
import { rateLimit } from './rateLimit.js';
import { CUSTOMER_PHOTO_MAX_BYTES, designAssets, editedImageUuids, ownedAssetUuids, saveCustomerPhoto } from './customerAssets.js';

// Render appends the connecting client as the last X-Forwarded-For entry.
export const clientAddress = req => {
  const header = req.headers['x-forwarded-for'];
  const last = typeof header === 'string' ? header.split(',').pop().trim() : '';
  return last || req.socket?.remoteAddress || 'unknown';
};

function sendError(res, error) {
  if (error instanceof DesignInputError || error instanceof OrderInputError || error instanceof ImpositionError || error instanceof PrintInputError) {
    return res.status(422).json({ message: error.message });
  }
  if (error instanceof NotFound) return res.status(404).json({ message: error.message });
  if (error instanceof Forbidden) return res.status(403).json({ message: error.message });
  if (error instanceof Conflict) return res.status(409).json({ message: error.message });
  console.error('Platform API error:', error?.name ?? 'Error');
  return res.status(500).json({ message: 'Something went wrong. Please try again.' });
}

const wrap = fn => (req, res) => Promise.resolve(fn(req, res)).catch(error => sendError(res, error));

/**
 * deps: {
 *   verify,          // workspace session middleware (sets req.user)
 *   getDb(),         // MongoDB Db
 *   findProduct(productUuid), findByIdempotency(key), insertOrder(doc),
 *   parsePhoto(req, res) -> { buffer, mimetype, originalname } | null,  // multipart 'photo'
 *   uploadCustomerPhoto(buffer) -> provider upload result,
 *   limits?          // override rate limits in tests
 * }
 */
export function createPlatformRouter(deps) {
  const router = express.Router();
  router.use((req, res, next) => { res.set('Cache-Control', 'private, no-store'); next(); });
  const limits = deps.limits ?? {};
  const guestLimiter = rateLimit({ windowMs: 60_000, max: limits.guest ?? 20, key: clientAddress });
  const editLimiter = rateLimit({ windowMs: 60_000, max: limits.edit ?? 120, key: clientAddress });
  const orderLimiter = rateLimit({ windowMs: 10 * 60_000, max: limits.order ?? 10, key: clientAddress });

  const staff = (...permissions) => (req, res, next) => deps.verify(req, res, () => {
    if (permissions.some(p => can(req.user, p))) return next();
    res.status(403).json({ message: 'Not authorized for this action.' });
  });
  const guest = req => guestKey(req.get('x-sk-guest'));
  const actorOf = req => String(req.user?.id ?? 'unknown');

  // ---- staff: identity & dashboard ---------------------------------------
  router.get('/me', staff('dashboard.view'), (req, res) => {
    res.json({ role: req.user.role, permissions: [...effectivePermissions(req.user)].sort() });
  });
  router.get('/permissions', staff('staff.manage'), (_req, res) => {
    res.json({ permissions: PERMISSIONS, roles: ROLES });
  });
  router.get('/dashboard', staff('dashboard.view'), wrap(async (_req, res) => {
    res.json({ counts: await platformCounts(deps.getDb()) });
  }));

  // ---- staff: templates & designs ----------------------------------------
  router.post('/templates', staff('templates.manage'), wrap(async (req, res) => {
    const { productUuid, title, document } = req.body ?? {};
    const product = await deps.findProduct(productUuid);
    if (!product) throw new NotFound('Product not found.');
    res.status(201).json(await createTemplate(deps.getDb(), { productUuid, title, document, actor: actorOf(req) }));
  }));
  router.post('/templates/:templateUuid/publish', staff('templates.manage'), wrap(async (req, res) => {
    res.json(await publishTemplate(deps.getDb(), { templateUuid: req.params.templateUuid, revisionUuid: req.body?.revisionUuid, actor: actorOf(req) }));
  }));
  router.patch('/templates/:templateUuid', staff('templates.manage'), wrap(async (req, res) => {
    res.json(await setTemplateOrderMode(deps.getDb(), { templateUuid: req.params.templateUuid, orderMode: req.body?.orderMode, actor: actorOf(req) }));
  }));
  router.get('/designs', staff('designs.edit'), wrap(async (req, res) => {
    const { kind, productUuid, before, limit } = req.query;
    res.json(await listDesigns(deps.getDb(), { kind, productUuid, before, limit }));
  }));
  router.patch('/designs/:designUuid', staff('designs.edit'), wrap(async (req, res) => {
    res.json(await renameDesign(deps.getDb(), { designUuid: req.params.designUuid, title: req.body?.title, actor: actorOf(req) }));
  }));
  router.get('/designs/:designUuid/template', staff('designs.edit'), wrap(async (req, res) => {
    res.json({ template: await templateForDesign(deps.getDb(), req.params.designUuid) });
  }));
  router.get('/templates', staff('templates.manage'), wrap(async (req, res) => {
    res.json({ templates: await listTemplates(deps.getDb(), { productUuid: req.query.productUuid }) });
  }));
  router.post('/designs', staff('designs.edit'), wrap(async (req, res) => {
    const { title, document, productUuid } = req.body ?? {};
    res.status(201).json(await createDesign(deps.getDb(), { title, document, productUuid: productUuid ?? null, owner: { kind: 'staff', id: actorOf(req) }, actor: actorOf(req) }));
  }));
  router.put('/designs/:designUuid', staff('designs.edit'), wrap(async (req, res) => {
    const { expectedRevision, document, autosave, note } = req.body ?? {};
    res.json(await saveRevision(deps.getDb(), { designUuid: req.params.designUuid, expectedRevision, document, note, actor: actorOf(req), source: autosave === true ? 'autosave' : 'editor' }));
  }));
  router.get('/designs/:designUuid/revisions', staff('designs.edit'), wrap(async (req, res) => {
    res.json({ revisions: await listRevisions(deps.getDb(), req.params.designUuid) });
  }));
  router.post('/designs/:designUuid/restore', staff('designs.edit'), wrap(async (req, res) => {
    res.json(await restoreRevision(deps.getDb(), { designUuid: req.params.designUuid, revisionUuid: req.body?.revisionUuid, expectedRevision: req.body?.expectedRevision, actor: actorOf(req) }));
  }));

  // ---- shared: images of a design (staff bearer or owning guest) ---------
  // Public assets plus private photos uploaded by the design's own owner.
  router.get('/designs/:designUuid/assets', editLimiter, wrap(async (req, res) => {
    const respond = async () => {
      const head = await deps.getDb().collection('design_documents').findOne({ designUuid: req.params.designUuid });
      if (!head || !isUuid(req.params.designUuid)) throw new NotFound('Design not found.');
      return head;
    };
    if (req.headers.authorization) {
      return staff('designs.edit', 'orders.approve_customer', 'production.print')(req, res, () =>
        respond().then(head => designAssets(deps.getDb(), head)).then(assets => res.json({ assets }), error => sendError(res, error)));
    }
    const key = guest(req);
    if (!key) throw new Forbidden('This design belongs to another session.');
    await getDesign(deps.getDb(), req.params.designUuid, { guest: key }); // ownership check
    res.json({ assets: await designAssets(deps.getDb(), await respond()) });
  }));

  // ---- shared: read a design (staff bearer or owning guest) --------------
  router.get('/designs/:designUuid', editLimiter, wrap(async (req, res) => {
    if (req.headers.authorization) {
      return staff('designs.edit', 'orders.approve_customer', 'production.print')(req, res, () =>
        getDesign(deps.getDb(), req.params.designUuid).then(design => res.json(design), error => sendError(res, error)));
    }
    const key = guest(req);
    if (!key) throw new Forbidden('This design belongs to another session.');
    res.json(await getDesign(deps.getDb(), req.params.designUuid, { guest: key }));
  }));

  // ---- media: resolve asset UUIDs to delivery URLs ------------------------
  // Only public, active assets are resolved, so this never exposes private
  // customer uploads. Used by the studio canvas and customer previews.
  router.get('/assets', editLimiter, wrap(async (req, res) => {
    const uuids = String(req.query.uuids ?? '').split(',').filter(Boolean);
    if (!uuids.length || uuids.length > 100 || uuids.some(u => !isUuid(u))) {
      return res.status(422).json({ message: 'Give 1 to 100 asset UUIDs.' });
    }
    const rows = await deps.getDb().collection('assets')
      .find({ assetUuid: { $in: [...new Set(uuids)] }, visibility: 'public', status: 'active' }, { projection: { _id: 0, assetUuid: 1, originalUrl: 1, width: 1, height: 1, format: 1, resourceType: 1, name: 1 } })
      .toArray();
    res.json({ assets: rows.map(a => ({ assetUuid: a.assetUuid, url: a.originalUrl, width: a.width, height: a.height, format: a.format, resourceType: a.resourceType, name: a.name ?? '' })) });
  }));

  // ---- customer: personalisation -----------------------------------------
  router.post('/guest-session', guestLimiter, (_req, res) => {
    res.status(201).json({ token: issueGuestToken() });
  });
  router.get('/products/:productUuid/personalization', editLimiter, wrap(async (req, res) => {
    const product = await deps.findProduct(req.params.productUuid);
    if (!product || product.published === false || product.active === false) throw new NotFound('Product not found.');
    const published = await publishedTemplateFor(deps.getDb(), req.params.productUuid);
    if (!published) return res.json({ available: false });
    res.json({ available: true, orderMode: orderModeOf(published.template), templateUuid: published.template.templateUuid, revisionUuid: published.revision.revisionUuid, document: published.revision.document, fields: customerFields(published.revision.document) });
  }));
  router.post('/products/:productUuid/designs', guestLimiter, wrap(async (req, res) => {
    const key = guest(req);
    if (!key) throw new Forbidden('Start a browser session first.');
    const product = await deps.findProduct(req.params.productUuid);
    if (!product || product.published === false || product.active === false) throw new NotFound('Product not found.');
    res.status(201).json(await startPersonalization(deps.getDb(), { productUuid: req.params.productUuid, guest: key }));
  }));
  router.patch('/designs/:designUuid/customer', editLimiter, wrap(async (req, res) => {
    const key = guest(req);
    if (!key) throw new Forbidden('This design belongs to another session.');
    const ownedAssets = await ownedAssetUuids(deps.getDb(), key, editedImageUuids(req.body?.edits));
    res.json(await customerEdit(deps.getDb(), { designUuid: req.params.designUuid, guest: key, expectedRevision: req.body?.expectedRevision, edits: req.body?.edits, ownedAssets }));
  }));
  router.post('/designs/:designUuid/photos', guestLimiter, wrap(async (req, res) => {
    const key = guest(req);
    if (!key) throw new Forbidden('This design belongs to another session.');
    if (!deps.parsePhoto || !deps.uploadCustomerPhoto) return res.status(503).json({ message: 'Photo upload is not available right now.' });
    const file = await deps.parsePhoto(req, res);
    if (!file) return res.status(400).json({ message: 'Choose one photo under ' + CUSTOMER_PHOTO_MAX_BYTES / 1024 / 1024 + ' MB.' });
    res.status(201).json(await saveCustomerPhoto(deps.getDb(), {
      designUuid: req.params.designUuid, guest: key, buffer: file.buffer, mimetype: file.mimetype, name: file.originalname, upload: deps.uploadCustomerPhoto,
    }));
  }));
  router.post('/orders', orderLimiter, wrap(async (req, res) => {
    const key = guest(req);
    if (!key) throw new Forbidden('Start a browser session first.');
    const { order, trackingToken, replayed } = await createPlatformOrder({ ...deps, db: deps.getDb() }, { guest: key, input: req.body });
    res.status(replayed ? 200 : 201).json({
      orderUuid: order.orderUuid,
      orderNumber: order.orderNumber,
      amountPaise: order.amountPaise,
      ...(trackingToken ? { trackingToken } : {}),
      whatsappText: whatsappOrderText(order),
      // With the tracking key this opens /track-order; neither alone is enough.
      ...(trackingToken && order._id ? { trackingRef: String(order._id) } : {}),
      replayed,
    });
  }));

  // ---- print planning (pure calculation, no files) -----------------------
  const printStaff = staff('designs.edit', 'production.print');
  router.get('/print/formats', printStaff, (_req, res) => res.json({ formats: EXPORT_FORMATS, dpi: STANDARD_DPI }));
  router.post('/print/check', printStaff, wrap(async (req, res) => {
    const { width, height, unit, bleed = 0, dpi, sourcePx, sourcePy, mode, minimumDpi } = req.body ?? {};
    const output = outputPixels({ width, height, unit, bleed, dpi });
    const result = { output, strategy: renderStrategy(output) };
    if (sourcePx !== undefined) {
      const effective = effectiveDpi({ sourcePx, sourcePy, boxWidthIn: output.inches.width, boxHeightIn: output.inches.height, mode });
      result.resolution = resolutionCheck({ effective, target: dpi, minimum: minimumDpi });
    }
    res.json(result);
  }));
  router.post('/print/plan', printStaff, wrap(async (req, res) => {
    const body = req.body ?? {};
    if (body.mode === 'mixed') return res.json(packMixed(body));
    const plan = autoGrid(body);
    const response = { ...plan };
    if (body.cropMarks !== false) response.cropMarks = plan.placements.map(p => cropMarks(p.trim));
    if (body.duplex) response.back = duplexBack(plan.placements, plan.sheet, body.flip ?? 'long');
    if (body.numbering) response.numbers = sequence({ ...body.numbering, count: Math.min(plan.quantity, 20000) });
    res.json(response);
  }));

  return router;
}
