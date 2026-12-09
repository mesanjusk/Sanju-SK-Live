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

export function ensureProductUuidIndex(collection) {
  if (!indexChecks.has(collection)) {
    const check = Promise.resolve().then(() => collection.createIndex(productUuidIndexKey, productUuidIndexOptions))
      .catch(error => { indexChecks.delete(collection); throw error; });
    indexChecks.set(collection, check);
  }
  return indexChecks.get(collection);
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
  await ensureProductUuidIndex(collection);
  for await (const { _id } of collection.find(missing, {
    projection: { _id: 1 }, sort: { _id: 1 }, limit, ...options,
  })) {
    const result = await collection.updateOne({ _id, ...missing }, { $set: { productUuid: randomUUID() } });
    report.matched += 1;
    report.assigned += result.modifiedCount;
  }
  return report;
}
