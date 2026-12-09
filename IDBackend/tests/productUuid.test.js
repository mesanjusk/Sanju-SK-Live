import assert from 'node:assert/strict';
import test from 'node:test';
import {backfillProductUuids, canonicalProductUuid, hasProductUuidIndex, productUuidIndexOptions} from '../utils/productUuid.js';

test('only the exact unique partial product UUID index is accepted', () => {
  const index = {key: {productUuid: 1}, ...productUuidIndexOptions};
  assert.equal(hasProductUuidIndex([index]), true);
  for (const extra of [{unique: false}, {key: {productUuid: 1, _id: 1}},
    {partialFilterExpression: {productUuid: {$type: 'string'}, active: true}},
    {partialFilterExpression: undefined}, {name: 'other'}]) {
    assert.equal(hasProductUuidIndex([{...index, ...extra}]), false);
  }
});

test('bounded backfill never writes on dry-run or dirty audit and only fills still-missing IDs', async () => {
  const existing = '83781abd-2074-484d-a8df-bac81afc5795';
  const rows = [{_id: 1}, {_id: 2}, {_id: 3, productUuid: existing}];
  let updates = 0, indexes = 0, invalid = 0, duplicates = 0;
  const absent = row => !Object.hasOwn(row, 'productUuid');
  const collection = {
    countDocuments: async () => rows.filter(absent).length,
    aggregate: pipeline => ({next: async () => {
      const count = pipeline.some(stage => stage.$group) ? duplicates : invalid;
      return count ? {count} : null;
    }}),
    listIndexes() { ++indexes; return {toArray: async () => [{key: {productUuid: 1}, ...productUuidIndexOptions}]}; },
    async *find(query, options) {
      assert.deepEqual(query, {productUuid: {$exists: false}});
      assert.deepEqual(options.projection, {_id: 1});
      for (const row of rows.filter(absent).slice(0, options.limit)) yield {_id: row._id};
    },
    async updateOne(query, update) {
      ++updates;
      assert.deepEqual(query.productUuid, {$exists: false});
      assert.deepEqual(Object.keys(update.$set), ['productUuid']);
      const row = rows.find(row => row._id === query._id);
      if (!absent(row)) return {modifiedCount: 0};
      Object.assign(row, update.$set);
      return {modifiedCount: 1};
    },
  };
  assert.deepEqual(await backfillProductUuids(collection), {missing: 2, invalid: 0, duplicateGroups: 0, matched: 0, assigned: 0});
  assert.equal(indexes, 0);
  invalid = 1;
  await assert.rejects(backfillProductUuids(collection, {apply: true}), /invalid or duplicate/);
  invalid = 0;
  duplicates = 1;
  await assert.rejects(backfillProductUuids(collection, {apply: true}), /invalid or duplicate/);
  duplicates = 0;
  assert.equal(indexes, 0);
  assert.equal(updates, 0);
  assert.equal((await backfillProductUuids(collection, {apply: true, limit: 1})).assigned, 1);
  const first = rows[0].productUuid;
  assert.match(first, canonicalProductUuid);
  const concurrent = await Promise.all([backfillProductUuids(collection, {apply: true}), backfillProductUuids(collection, {apply: true})]);
  assert.equal(concurrent.reduce((count, report) => count + report.assigned, 0), 1);
  assert.equal((await backfillProductUuids(collection, {apply: true})).assigned, 0);
  assert.equal(rows[0].productUuid, first);
  assert.match(rows[1].productUuid, canonicalProductUuid);
  assert.equal(rows[2].productUuid, existing);
  assert.equal(indexes, 1);
});
