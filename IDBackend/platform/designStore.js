// Persistence for SK Design Studio: templates, customer/staff designs and
// immutable revisions. Works on a MongoDB Db (or a test double exposing
// `collection(name)` with the driver methods used here).
//
// Identity chain: Product UUID -> Template UUID -> Design UUID -> Revision UUID.
// Revisions are insert-only. Approving or ordering a revision never changes
// it, and editing a template never touches designs made from it: customer
// designs record the template revision they were started from.

import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { DesignInputError, applyCustomerEdits, customerFields, designAssetUuids, designHash, normalizeDesign } from './designDocument.js';

export class NotFound extends Error {}
export class Conflict extends Error {}
export class Forbidden extends Error {}

const DESIGNS = 'design_documents';
const REVISIONS = 'design_revisions';
const TEMPLATES = 'design_templates';
const AUDIT = 'audit_logs';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export const isUuid = v => typeof v === 'string' && UUID.test(v);
const requireUuid = (v, label) => { if (!isUuid(v)) throw new NotFound(label + ' not found.'); return v; };

// ---- guest identity -------------------------------------------------------
// A guest token lets a browser keep editing its own drafts. Only its SHA-256
// is stored. It never grants access to orders or other customers' data.
export function issueGuestToken() {
  return randomBytes(32).toString('base64url');
}
export function guestKey(token) {
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  return createHash('sha256').update('sk-guest:v1:' + token).digest('hex');
}

async function audit(db, entry) {
  await db.collection(AUDIT).insertOne({ auditUuid: randomUUID(), createdAt: new Date(), ...entry });
}

async function insertRevision(db, { designUuid, revision, document, actor, source, note }) {
  const row = {
    revisionUuid: randomUUID(),
    designUuid,
    revision,
    document,
    documentHash: designHash(document),
    assetUuids: designAssetUuids(document),
    source,
    note: typeof note === 'string' ? note.slice(0, 200) : '',
    actor,
    createdAt: new Date(),
  };
  try {
    await db.collection(REVISIONS).insertOne(row);
  } catch (error) {
    // Unique (designUuid, revision): someone else saved first.
    if (error?.code === 11000) throw new Conflict('This design changed elsewhere. Reload to continue.');
    throw error;
  }
  return row;
}

function headView(head, revisionRow) {
  return {
    designUuid: head.designUuid,
    kind: head.kind,
    title: head.title,
    productUuid: head.productUuid ?? null,
    templateUuid: head.templateUuid ?? null,
    baseRevisionUuid: head.baseRevisionUuid ?? null,
    revision: head.revision,
    revisionUuid: head.currentRevisionUuid,
    updatedAt: head.updatedAt,
    locked: Boolean(head.lockedForOrder),
    ...(revisionRow ? { document: revisionRow.document } : {}),
  };
}

/** Create a design (kind 'design') or a template's master design (kind 'template'). */
export async function createDesign(db, { kind = 'design', title = 'Untitled design', document, productUuid = null, templateUuid = null, baseRevisionUuid = null, owner, actor, source = 'editor', customerEdits }) {
  if (!['design', 'template'].includes(kind)) throw new Error('Invalid design kind.');
  if (!owner || !['staff', 'guest', 'customer'].includes(owner.kind) || typeof owner.id !== 'string') throw new Error('Design owner is required.');
  const doc = normalizeDesign(document);
  const designUuid = randomUUID();
  const rev = await insertRevision(db, { designUuid, revision: 1, document: doc, actor, source });
  const now = new Date();
  const head = {
    designUuid, kind,
    title: String(title).trim().slice(0, 120) || 'Untitled design',
    productUuid, templateUuid, baseRevisionUuid,
    ownerKind: owner.kind, ownerId: owner.id,
    revision: 1, currentRevisionUuid: rev.revisionUuid, documentHash: rev.documentHash,
    assetUuids: rev.assetUuids,
    ...(customerEdits ? { customerEdits } : {}),
    createdAt: now, updatedAt: now,
  };
  await db.collection(DESIGNS).insertOne(head);
  return headView(head, rev);
}

async function loadHead(db, designUuid) {
  const head = await db.collection(DESIGNS).findOne({ designUuid: requireUuid(designUuid, 'Design') });
  if (!head) throw new NotFound('Design not found.');
  return head;
}

/** Access rule: staff need designs.edit (checked by the route); guests must own it. */
export function assertGuestOwns(head, key) {
  if (!key || head.ownerKind !== 'guest' || head.ownerId !== key) throw new Forbidden('This design belongs to another session.');
}

export async function getDesign(db, designUuid, { guest } = {}) {
  const head = await loadHead(db, designUuid);
  if (guest !== undefined) assertGuestOwns(head, guest);
  const rev = await db.collection(REVISIONS).findOne({ revisionUuid: head.currentRevisionUuid });
  if (!rev) throw new NotFound('Design revision not found.');
  return headView(head, rev);
}

/** Save a new revision of a full document (staff editor / autosave). */
export async function saveRevision(db, { designUuid, expectedRevision, document, actor, source = 'editor', note }) {
  if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 1) throw new Conflict('Reload the design before saving.');
  const head = await loadHead(db, designUuid);
  if (head.revision !== expectedRevision) throw new Conflict('This design changed elsewhere. Reload to continue.');
  const doc = normalizeDesign(document);
  const hash = designHash(doc);
  if (hash === head.documentHash && source === 'autosave') return headView(head); // nothing changed
  return commitRevision(db, head, { document: doc, actor, source, note });
}

async function commitRevision(db, head, { document, actor, source, note, extra = {} }) {
  const rev = await insertRevision(db, { designUuid: head.designUuid, revision: head.revision + 1, document, actor, source, note });
  const now = new Date();
  const result = await db.collection(DESIGNS).updateOne(
    { designUuid: head.designUuid, revision: head.revision },
    { $set: { revision: rev.revision, currentRevisionUuid: rev.revisionUuid, documentHash: rev.documentHash, assetUuids: rev.assetUuids, updatedAt: now, ...extra } },
  );
  if (result.matchedCount !== 1) throw new Conflict('This design changed elsewhere. Reload to continue.');
  return headView({ ...head, ...extra, revision: rev.revision, currentRevisionUuid: rev.revisionUuid, updatedAt: now }, rev);
}

export async function listRevisions(db, designUuid, { limit = 50, guest } = {}) {
  const head = await loadHead(db, designUuid);
  if (guest !== undefined) assertGuestOwns(head, guest);
  const rows = await db.collection(REVISIONS)
    .find({ designUuid: head.designUuid }, { projection: { _id: 0, document: 0 } })
    .sort({ revision: -1 }).limit(Math.min(Math.max(1, limit), 200)).toArray();
  return rows;
}

/** Restore = new revision with an earlier document; history is never rewritten. */
export async function restoreRevision(db, { designUuid, revisionUuid, expectedRevision, actor }) {
  const head = await loadHead(db, designUuid);
  if (head.revision !== expectedRevision) throw new Conflict('This design changed elsewhere. Reload to continue.');
  const old = await db.collection(REVISIONS).findOne({ revisionUuid: requireUuid(revisionUuid, 'Revision'), designUuid: head.designUuid });
  if (!old) throw new NotFound('Revision not found.');
  return commitRevision(db, head, { document: old.document, actor, source: 'restore', note: 'Restored revision ' + old.revision });
}

/** Staff design list, newest first. Never includes documents. */
export async function listDesigns(db, { kind, productUuid, limit = 50, before } = {}) {
  const filter = {};
  if (kind !== undefined) {
    if (!['design', 'template'].includes(kind)) throw new NotFound('Unknown design kind.');
    filter.kind = kind;
  }
  if (productUuid !== undefined) filter.productUuid = requireUuid(productUuid, 'Product');
  if (before !== undefined) {
    const date = new Date(before);
    if (Number.isNaN(date.getTime())) throw new NotFound('Invalid cursor.');
    filter.updatedAt = { $lt: date };
  }
  const size = Math.min(Math.max(1, Number(limit) || 50), 100);
  const rows = await db.collection(DESIGNS)
    .find(filter, { projection: { _id: 0, designUuid: 1, kind: 1, title: 1, productUuid: 1, templateUuid: 1, ownerKind: 1, revision: 1, currentRevisionUuid: 1, lockedForOrder: 1, updatedAt: 1, createdAt: 1 } })
    .sort({ updatedAt: -1 }).limit(size + 1).toArray();
  const items = rows.slice(0, size);
  return { items, nextCursor: rows.length > size ? items.at(-1).updatedAt.toISOString() : null };
}

export async function renameDesign(db, { designUuid, title, actor }) {
  const clean = typeof title === 'string' ? title.trim().slice(0, 120) : '';
  if (!clean) throw new Conflict('Enter a design name.');
  const head = await loadHead(db, designUuid);
  await db.collection(DESIGNS).updateOne({ designUuid: head.designUuid }, { $set: { title: clean, updatedAt: new Date() } });
  if (head.kind === 'template') await db.collection(TEMPLATES).updateOne({ designUuid: head.designUuid }, { $set: { title: clean, updatedAt: new Date() } });
  await audit(db, { entity: 'design', entityUuid: head.designUuid, action: 'renamed', actor });
  return { designUuid: head.designUuid, title: clean };
}

/** Templates for a product (staff view, any status). */
export async function listTemplates(db, { productUuid }) {
  return db.collection(TEMPLATES)
    .find({ productUuid: requireUuid(productUuid, 'Product') }, { projection: { _id: 0 } })
    .sort({ updatedAt: -1 }).limit(50).toArray();
}

/** Template record for a template master design, if any. */
export async function templateForDesign(db, designUuid) {
  return db.collection(TEMPLATES).findOne({ designUuid: requireUuid(designUuid, 'Design') }, { projection: { _id: 0 } });
}

// ---- templates ------------------------------------------------------------

/** Create a template for a product with its master design. */
export async function createTemplate(db, { productUuid, title, document, actor }) {
  requireUuid(productUuid, 'Product');
  const templateUuid = randomUUID();
  const design = await createDesign(db, { kind: 'template', title, document, productUuid, templateUuid, owner: { kind: 'staff', id: String(actor) }, actor });
  const now = new Date();
  await db.collection(TEMPLATES).insertOne({
    templateUuid, productUuid, designUuid: design.designUuid,
    title: design.title, status: 'draft', publishedRevisionUuid: null, orderMode: 'online',
    createdAt: now, updatedAt: now,
  });
  await audit(db, { entity: 'template', entityUuid: templateUuid, action: 'created', actor });
  return { templateUuid, productUuid, design };
}

/** Publish a specific revision of the template's design for customers. */
export async function publishTemplate(db, { templateUuid, revisionUuid, actor }) {
  const template = await db.collection(TEMPLATES).findOne({ templateUuid: requireUuid(templateUuid, 'Template') });
  if (!template) throw new NotFound('Template not found.');
  const rev = await db.collection(REVISIONS).findOne({ revisionUuid: requireUuid(revisionUuid, 'Revision'), designUuid: template.designUuid });
  if (!rev) throw new NotFound('That revision does not belong to this template.');
  if (!customerFields(rev.document).length) throw new Conflict('Mark at least one layer as customer-editable before publishing.');
  await db.collection(TEMPLATES).updateOne({ templateUuid }, { $set: { status: 'published', publishedRevisionUuid: rev.revisionUuid, updatedAt: new Date() } });
  await audit(db, { entity: 'template', entityUuid: templateUuid, action: 'published', revisionUuid: rev.revisionUuid, actor });
  return { templateUuid, publishedRevisionUuid: rev.revisionUuid };
}

/** How customers finish ordering this product: saved online order, or sent on WhatsApp. */
export const ORDER_MODES = Object.freeze(['online', 'whatsapp']);
export function orderModeOf(template) {
  return ORDER_MODES.includes(template?.orderMode) ? template.orderMode : 'online';
}

export async function setTemplateOrderMode(db, { templateUuid, orderMode, actor }) {
  if (!ORDER_MODES.includes(orderMode)) throw new DesignInputError('Choose online or WhatsApp ordering.');
  const result = await db.collection(TEMPLATES).updateOne({ templateUuid: requireUuid(templateUuid, 'Template') }, { $set: { orderMode, updatedAt: new Date() } });
  if (result.matchedCount !== 1) throw new NotFound('Template not found.');
  await audit(db, { entity: 'template', entityUuid: templateUuid, action: 'order_mode', orderMode, actor });
  return { templateUuid, orderMode };
}

export async function publishedTemplateFor(db, productUuid) {
  const template = await db.collection(TEMPLATES).findOne({ productUuid: requireUuid(productUuid, 'Product'), status: 'published' }, { sort: { updatedAt: -1 } });
  if (!template?.publishedRevisionUuid) return null;
  const rev = await db.collection(REVISIONS).findOne({ revisionUuid: template.publishedRevisionUuid });
  if (!rev) return null;
  return { template, revision: rev, fields: customerFields(rev.document) };
}

// ---- customer personalisation --------------------------------------------

/** Start a customer's draft from the product's published template. */
export async function startPersonalization(db, { productUuid, guest }) {
  if (!guest) throw new Forbidden('A browser session is required.');
  const published = await publishedTemplateFor(db, productUuid);
  if (!published) throw new NotFound('This product has no personalisable design yet.');
  const design = await createDesign(db, {
    kind: 'design',
    title: published.template.title,
    document: published.revision.document,
    productUuid,
    templateUuid: published.template.templateUuid,
    baseRevisionUuid: published.revision.revisionUuid,
    owner: { kind: 'guest', id: guest },
    actor: 'guest',
    source: 'customer',
    customerEdits: {},
  });
  return { ...design, fields: published.fields };
}

/**
 * Apply customer edits. Edits merge with earlier ones and are re-applied to
 * the template revision the draft started from, so the result can only ever
 * be "template + permitted changes".
 */
export async function customerEdit(db, { designUuid, guest, expectedRevision, edits, ownedAssets = [] }) {
  const head = await loadHead(db, designUuid);
  assertGuestOwns(head, guest);
  if (head.revision !== expectedRevision) throw new Conflict('This design changed in another tab. Reload to continue.');
  if (head.lockedForOrder) throw new Conflict('This design is already part of an order.');
  const base = await db.collection(REVISIONS).findOne({ revisionUuid: head.baseRevisionUuid });
  if (!base) throw new NotFound('The original template is unavailable.');
  const merged = { ...(head.customerEdits ?? {}) };
  for (const [layerId, change] of Object.entries(edits ?? {})) merged[layerId] = { ...(merged[layerId] ?? {}), ...change };
  const document = applyCustomerEdits(base.document, merged, { ownedAssets });
  return commitRevision(db, head, { document, actor: 'guest', source: 'customer', extra: { customerEdits: merged } });
}

/** Mark a design as used by an order; its current revision is the order snapshot. */
export async function lockForOrder(db, { designUuid, guest, orderUuid, productUuid }) {
  const head = await loadHead(db, designUuid);
  if (guest !== undefined) assertGuestOwns(head, guest);
  if (productUuid !== undefined && head.productUuid !== productUuid) throw new Conflict('This design was made for a different product.');
  const result = await db.collection(DESIGNS).updateOne(
    { designUuid: head.designUuid, revision: head.revision, lockedForOrder: { $exists: false } },
    { $set: { lockedForOrder: orderUuid, updatedAt: new Date() } },
  );
  if (result.matchedCount !== 1) throw new Conflict('This design is already part of an order.');
  return { designUuid: head.designUuid, revisionUuid: head.currentRevisionUuid, documentHash: head.documentHash, templateUuid: head.templateUuid };
}

/** Undo lockForOrder when the order could not be saved. */
export async function unlockForOrder(db, { designUuid, orderUuid }) {
  await db.collection(DESIGNS).updateOne({ designUuid, lockedForOrder: orderUuid }, { $unset: { lockedForOrder: '' } });
}

/** Asset UUIDs still referenced by any design revision (blocks deletion). */
export async function assetInUse(db, assetUuid) {
  return Boolean(await db.collection(REVISIONS).findOne({ assetUuids: assetUuid }, { projection: { _id: 1 } }));
}
