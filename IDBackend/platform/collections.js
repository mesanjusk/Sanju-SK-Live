import { webCollection } from '../utils/collectionPrefix.mjs';
// Declarative schema for the SanjuSK.in platform database.
//
// Logical names follow the platform design; physical names keep the
// collections the running code already uses, so there is exactly one
// collection per logical entity:
//   products        -> listings          (Listing model, productUuid)
//   media_assets    -> assets            (asset library, assetUuid)
//   orders          -> commerceorders    (orderUuid)
//   users           -> users             (User_uuid)
//
// Collections owned by a Mongoose model (`model: true`) get their indexes from
// the model's createIndexes(); this list only adds indexes the models lack, so
// index options never conflict.
//
// `ensurePlatformDatabase` is repeat-safe: it creates missing collections and
// indexes and never drops, renames or rewrites data.

const unique = (key, extra = {}) => ({ key, unique: true, ...extra });
const partialUnique = (field, type = 'string') => ({
  key: { [field]: 1 },
  unique: true,
  partialFilterExpression: { [field]: { $type: type } },
});

export const PLATFORM_COLLECTIONS = Object.freeze([
  {
    logical: 'users', name: 'users', uuid: 'User_uuid', model: true,
    indexes: [{ key: { role: 1 } }],
  },
  {
    logical: 'roles', name: 'roles', uuid: 'key',
    indexes: [unique({ key: 1 })],
  },
  {
    logical: 'customers', name: 'customers', uuid: 'customerUuid',
    indexes: [unique({ customerUuid: 1 }), partialUnique('mobile'), { key: { createdAt: -1 } }],
  },
  {
    logical: 'categories', name: 'categories', model: true,
    indexes: [],
  },
  {
    logical: 'products', name: 'listings', uuid: 'productUuid', model: true,
    indexes: [{ key: { published: 1, active: 1, createdAt: -1 } }, partialUnique('sku')],
  },
  {
    logical: 'media_assets', name: 'assets', uuid: 'assetUuid',
    indexes: [
      unique({ assetUuid: 1 }, { sparse: true }),
      { key: { checksum: 1, visibility: 1, status: 1, resourceType: 1 } },
      { key: { originalUrl: 1, visibility: 1, status: 1 } },
      { key: { role: 1, createdAt: -1 } },
      { key: { tags: 1 } },
    ],
  },
  {
    logical: 'design_templates', name: 'design_templates', uuid: 'templateUuid',
    indexes: [
      unique({ templateUuid: 1 }),
      unique({ designUuid: 1 }),
      { key: { productUuid: 1, status: 1, updatedAt: -1 } },
    ],
  },
  {
    // Existing text-overlay templates (customer text personalisation in
    // production today). Kept until SK Design Studio templates replace them.
    logical: 'legacy_text_templates', name: 'print_templates', uuid: 'templateUuid', legacy: true,
    indexes: [unique({ designUuid: 1 }, { sparse: true }), unique({ templateUuid: 1 }, { sparse: true })],
  },
  {
    logical: 'legacy_text_template_revisions', name: 'print_template_revisions', uuid: 'revisionUuid', legacy: true,
    indexes: [unique({ revisionUuid: 1 }, { sparse: true })],
  },
  {
    logical: 'design_documents', name: 'design_documents', uuid: 'designUuid',
    indexes: [
      unique({ designUuid: 1 }),
      { key: { productUuid: 1, updatedAt: -1 } },
      { key: { ownerKind: 1, ownerId: 1, updatedAt: -1 } },
    ],
  },
  {
    logical: 'design_revisions', name: 'design_revisions', uuid: 'revisionUuid',
    indexes: [
      unique({ revisionUuid: 1 }),
      unique({ designUuid: 1, revision: 1 }),
      { key: { designUuid: 1, createdAt: -1 } },
      { key: { assetUuids: 1 } },
    ],
  },
  {
    logical: 'orders', name: 'commerceorders', uuid: 'orderUuid', model: true,
    indexes: [{ key: { productUuid: 1, createdAt: -1 } }],
  },
  {
    logical: 'order_events', name: 'order_events', uuid: 'eventUuid',
    indexes: [unique({ eventUuid: 1 }), { key: { orderUuid: 1, createdAt: 1 } }],
  },
  {
    logical: 'production_jobs', name: 'production_jobs', uuid: 'jobUuid',
    indexes: [unique({ jobUuid: 1 }), { key: { orderUuid: 1 } }, { key: { status: 1, createdAt: -1 } }],
  },
  {
    logical: 'payments', name: 'payments', uuid: 'paymentUuid',
    indexes: [unique({ paymentUuid: 1 }), { key: { orderUuid: 1, createdAt: -1 } }],
  },
  {
    logical: 'print_presets', name: 'print_presets', uuid: 'presetUuid',
    indexes: [unique({ presetUuid: 1 }), unique({ key: 1 })],
  },
  {
    logical: 'ai_usage', name: 'ai_usage', uuid: 'usageUuid',
    indexes: [unique({ usageUuid: 1 }), { key: { userId: 1, createdAt: -1 } }, { key: { month: 1, provider: 1 } }],
  },
  {
    logical: 'settings', name: 'settings',
    indexes: [unique({ key: 1 })],
  },
  {
    logical: 'audit_logs', name: 'audit_logs', uuid: 'auditUuid',
    indexes: [unique({ auditUuid: 1 }), { key: { createdAt: -1 } }, { key: { entity: 1, entityUuid: 1, createdAt: -1 } }],
  },
]);

export function collectionFor(logical) {
  const entry = PLATFORM_COLLECTIONS.find(c => c.logical === logical);
  if (!entry) throw new Error('Unknown platform collection: ' + logical);
  return entry.name;
}

const DATABASE_NAME = /^[A-Za-z0-9_-]{1,63}$/;

/** The database this deployment must use. Defaults to the live database. */
export function expectedDatabaseName(env = process.env) {
  const name = env.SK_DATABASE_NAME?.trim() || 'sanjusk_fresh';
  if (!DATABASE_NAME.test(name)) throw new Error('SK_DATABASE_NAME is not a valid database name.');
  return name;
}

/**
 * Create missing collections and indexes. Returns a report; never deletes.
 * `db` is a MongoDB Db (driver) instance.
 */
export async function ensurePlatformDatabase(db, { expectedName = expectedDatabaseName() } = {}) {
  if (db.databaseName !== expectedName) {
    throw new Error('Refusing to initialise "' + db.databaseName + '"; expected "' + expectedName + '".');
  }
  const existing = new Set((await db.listCollections({}, { nameOnly: true }).toArray()).map(c => c.name));
  const report = [];
  for (const spec of PLATFORM_COLLECTIONS) {
    // Physical name: web_<name> while sharing the MIS database, else unchanged.
    const name = webCollection(spec.name);
    const created = !existing.has(name);
    if (created) await db.createCollection(name);
    const indexes = [];
    for (const { key, ...options } of spec.indexes) {
      indexes.push(await db.collection(name).createIndex(key, options));
    }
    report.push({ logical: spec.logical, collection: name, created, indexes });
  }
  return report;
}

/** Real record counts for the admin dashboard. Missing collections count as 0. */
export async function platformCounts(db) {
  const keys = ['products', 'media_assets', 'design_templates', 'design_documents', 'orders', 'customers', 'users', 'production_jobs'];
  const out = {};
  await Promise.all(keys.map(async logical => {
    out[logical] = await db.collection(collectionFor(logical)).estimatedDocumentCount().catch(() => 0);
  }));
  return out;
}
