
export const canonicalProductUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export const productUuidIndexKey = { productUuid: 1 };
export const productUuidIndexOptions = {
  name: 'listing_product_uuid_unique',
  unique: true,
  partialFilterExpression: { productUuid: { $type: 'string' } },
};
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
