import { randomUUID } from 'node:crypto';

export const canonicalProductUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export const productUuidIndexKey = { productUuid: 1 };
export const productUuidIndexOptions = {
  name: 'listing_product_uuid_unique',
  unique: true,
  partialFilterExpression: { productUuid: { $type: 'string' } },
};
const missing = { productUuid: { $exists: false } };
const indexChecks = new WeakMap();

export function hasProductUuidIndex(indexes) {
  return indexes.some(index => {
    const key = index?.key ?? {};
    const partial = index?.partialFilterExpression ?? {};
    const type = partial.productUuid ?? {};
    return index?.name === productUuidIndexOptions.name && index.unique === true &&
      Object.keys(key).length === 1 && key.productUuid === 1 &&
      Object.keys(partial).length === 1 && Object.keys(type).length === 1 && type.$type === 'string';
  });
}

export function verifyProductUuidIndex(collection) {
  const cached = indexChecks.get(collection);
  if (cached && cached.until > Date.now()) return cached.check;
  // Share in-flight verification; a positive result is only cached briefly.
  const pending = { until: Infinity };
  pending.check = Promise.resolve().then(async () => {
    const indexes = await collection.listIndexes({ maxTimeMS: 3000 }).toArray();
    if (!hasProductUuidIndex(indexes)) throw Object.assign(new Error('Product UUID index is unavailable.'), { code: 'UUID_INDEX_MISSING' });
    pending.until = Date.now() + 30000;
  }).catch(error => { indexChecks.delete(collection); throw error; });
  indexChecks.set(collection, pending);
  return pending.check;
}

export async function prepareProductUuidIndex(collection) {
  await collection.createIndex(productUuidIndexKey, productUuidIndexOptions);
  indexChecks.delete(collection);
  await verifyProductUuidIndex(collection);
}

export function assignNewProductUuid(listing) {
  if (listing.isNew && listing.productUuid === undefined) listing.productUuid = randomUUID();
}

export async function backfillProductUuids(collection, { apply = false, limit = 200 } = {}) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 1000) throw new TypeError('Limit must be between 1 and 1000.');
  // Use aggregation $type to distinguish an actual scalar string from an array
  // containing strings, which a query-level $type can otherwise match.
  const report = { missing: 0, invalid: 0, duplicateGroups: 0, matched: 0, assigned: 0 };
  const options = { maxTimeMS: 15000 };
  report.missing = await collection.countDocuments(missing, options);
  const invalid = await collection.aggregate([
    { $project: { valid: { $switch: {
      branches: [
        { case: { $eq: [{ $type: '$productUuid' }, 'missing'] }, then: true },
        { case: { $eq: [{ $type: '$productUuid' }, 'string'] },
          then: { $regexMatch: { input: '$productUuid', regex: canonicalProductUuid } } },
      ],
      default: false,
    } } } },
    { $match: { valid: false } },
    { $count: 'count' },
  ], options).next();
  report.invalid = invalid?.count ?? 0;
  const duplicates = await collection.aggregate([
    { $match: { productUuid: { $type: 'string' } } },
    { $group: { _id: '$productUuid', count: { $sum: 1 } } },
    { $match: { count: { $gt: 1 } } },
    { $count: 'count' },
  ], options).next();
  report.duplicateGroups = duplicates?.count ?? 0;
  if (!apply) return report;
  if (report.invalid || report.duplicateGroups) throw new Error('Product UUID audit found invalid or duplicate IDs; no backfill performed.');
  await verifyProductUuidIndex(collection);
  for await (const { _id } of collection.find(missing, {
    projection: { _id: 1 }, sort: { _id: 1 }, limit, ...options,
  })) {
    const result = await collection.updateOne({ _id, ...missing }, { $set: { productUuid: randomUUID() } });
    report.matched += 1;
    report.assigned += result.modifiedCount;
  }
  return report;
}
