import { randomUUID } from 'node:crypto';
import { templateHash } from './printTemplate.js';

const VERSION = /^[A-Za-z0-9_-]{1,80}$/;
const PRODUCT = /^[a-f0-9]{24}$/;
const PAGE_SIZE = 25;
export const isTemplateVersion = value => typeof value === 'string' && VERSION.test(value);

const DESIGN_UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
export const isDesignUuid = value => typeof value === 'string' && DESIGN_UUID.test(value);

// Public quotes/editors consume the original template shape, never catalogue identity metadata.
export const publishedPrintTemplate = current => current?.template?.enabled ? current.template : null;

export class StalePrintTemplate extends Error {}
export class PrintRevisionConflict extends Error {}
export class PrintRevisionPreconditionRequired extends Error {}
export const LEGACY_REVISION_MESSAGE = 'The saved template has no valid version. Ask an administrator to review this product’s existing template record before editing; it was not changed.';

function prefix(productId) {
  const id = String(productId);
  if (!PRODUCT.test(id)) throw new Error('Invalid template product ID.');
  return id + ':';
}

function revisionKey(productId, version) {
  if (!isTemplateVersion(version)) throw new Error('Invalid template version.');
  return prefix(productId) + version;
}

export function getPrintRevision({ revisions, productId, version }) {
  return revisions.findOne({ _id: revisionKey(productId, version) }, {
    projection: { _id: 0, designUuid: 1, templateUuid: 1, revisionUuid: 1, productUuid: 1, template: 1, templateSha256: 1, recordedAt: 1, origin: 1 },
  });
}

// Range over the existing unique _id index. Old product/version IDs and
// public routes are untouched, and history listing never fetches full designs.
export async function listPrintRevisions({ revisions, productId, after }) {
  const start = prefix(productId);
  if (after !== undefined && !isTemplateVersion(after)) throw new Error('Invalid revision cursor.');
  const idRange = { $lt: start.slice(0, -1) + ';', ...(after === undefined ? { $gte: start } : { $gt: start + after }) };
  const rows = await revisions.find({ _id: idRange }, {
    projection: { _id: 0, designUuid: 1, templateUuid: 1, revisionUuid: 1, productUuid: 1, version: 1, schemaVersion: 1, published: 1, recordedAt: 1, origin: 1 },
  }).sort({ _id: 1 }).limit(PAGE_SIZE + 1).toArray();
  const items = rows.slice(0, PAGE_SIZE);
  return { items, nextCursor: rows.length > PAGE_SIZE ? items.at(-1).version : null };
}

async function preserveRevision({ revisions, session, productId, template, recordedAt, actorId, origin, designUuid, templateUuid, revisionUuid, productUuid }) {
  const _id = revisionKey(productId, template.version);
  const templateSha256 = templateHash(template);
  try {
    // Including the hash in the unique-key match makes disagreement fail
    // closed rather than replacing or silently accepting a historical snapshot.
    await revisions.updateOne({ _id, templateSha256 }, { $setOnInsert: {
      productId, template: structuredClone(template), version: template.version,
      schemaVersion: template.schemaVersion, published: template.enabled === true,
      recordedAt, actorId, origin, ...(revisionUuid ? {revisionUuid, templateUuid, productUuid} : {}), ...(designUuid === undefined ? {} : { designUuid }),
    } }, { session, upsert: true });
  } catch (error) {
    if (error?.code === 11000 && !error.hasErrorLabel?.('TransientTransactionError'))
      throw new PrintRevisionConflict('The saved revision conflicted. Reload the template and check history.');
    throw error;
  }
}

export async function savePrintRevision({ templates, revisions, client, productId, productUuid, next, expectedVersion, actorId, now = new Date() }) {
  if (expectedVersion !== null && !isTemplateVersion(expectedVersion))
    throw new PrintRevisionPreconditionRequired('Reload the template editor before saving. A saved version or explicit new-template confirmation is required.');
  // Outside the retry callback: one candidate identity per save attempt.
  const newDesignUuid = randomUUID();
  const newTemplateUuid = randomUUID();
  const revisionUuid = randomUUID();
  let designUuid, templateUuid;
  const session = client.startSession();
  try {
    await session.withTransaction(async () => {
      const current = await templates.findOne({ _id: productId }, { session });
      const stored = current?.template ?? null;
      if (stored !== null && !isTemplateVersion(stored.version))
        throw new PrintRevisionConflict(LEGACY_REVISION_MESSAGE);
      if (expectedVersion !== (stored?.version ?? null))
        throw new StalePrintTemplate('This template changed. Reload before saving again.');
      if (current?.designUuid !== undefined && !isDesignUuid(current.designUuid))
        throw new PrintRevisionConflict('The saved design identity is invalid. Ask an administrator to review this template.');
      designUuid = current?.designUuid ?? newDesignUuid;
      templateUuid = current?.templateUuid ?? newTemplateUuid;
      if (stored !== null) await preserveRevision({
        revisions, session, productId, template: stored,
        recordedAt: current.updatedAt instanceof Date ? current.updatedAt : now, actorId: null, origin: 'legacy-capture', designUuid: current.designUuid,
      });
      await preserveRevision({
        revisions, session, productId, template: next, recordedAt: now, actorId, origin: 'editor-save', designUuid, ...(productUuid ? {templateUuid, revisionUuid, productUuid} : {}),
      });
      // The active pointer and both historical records commit together; no
      // standalone fallback can publish a template without its revision.
      try {
        await templates.updateOne({ _id: productId }, { $set: { template: next, updatedAt: now, designUuid, ...(productUuid ? {templateUuid, revisionUuid, productUuid} : {}) } }, { session, upsert: true });
      } catch (error) {
        if (error?.code === 11000 && !error.hasErrorLabel?.('TransientTransactionError'))
          throw new StalePrintTemplate('This template changed. Reload before saving again.');
        throw error;
      }
    }, { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' }, maxCommitTimeMS: 10000 });
  } finally {
    await session.endSession();
  }
  return { designUuid, ...(productUuid ? {templateUuid, revisionUuid} : {}) };
}
