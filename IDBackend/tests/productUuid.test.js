import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import express from 'express';
import Listing from '../models/Listing.js';
import CatalogCacheRevision from '../models/CatalogCacheRevision.js';
import listingRouter from '../routes/listing.js';
import {backfillProductUuids, canonicalProductUuid, productUuidIndexOptions} from '../utils/productUuid.js';

test('the actual listing creation route allocates an immutable server UUID behind the unique index', async t => {
  let indexCalls = 0;
  const writes = [];
  t.mock.method(Listing.collection, 'createIndex', async (key, options) => {
    assert.deepEqual(key, {productUuid: 1});
    assert.deepEqual(options, productUuidIndexOptions);
    if (++indexCalls === 1) throw new Error('synthetic index unavailable');
    return options.name;
  });
  t.mock.method(Listing.collection, 'insertOne', async doc => {
    writes.push(doc);
    return { insertedId: doc._id };
  });
  t.mock.method(CatalogCacheRevision, 'findByIdAndUpdate', async () => ({revision: 1}));
  const app = express().use(express.json()).use('/api/listings', listingRouter);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const post = () => fetch('http://127.0.0.1:' + server.address().port + '/api/listings', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({ title: 'Synthetic listing test', published: false, price: 123,
      productUuid: 'f2552b7a-1411-435a-9f7b-80e110537310' }),
  });
  assert.equal((await post()).status, 503);
  assert.equal(writes.length, 0);
  const result = await post();
  assert.equal(result.status, 201);
  const body = await result.json();
  assert.ok(!Object.hasOwn(body, 'productUuid'));
  assert.equal(body.price, 123);
  assert.match(body.slug, /^synthetic-listing-test/);
  assert.match(writes[0].productUuid, canonicalProductUuid);
  assert.notEqual(writes[0].productUuid, 'f2552b7a-1411-435a-9f7b-80e110537310');
  const existing = Listing.hydrate(writes[0]);
  existing.productUuid = 'f2552b7a-1411-435a-9f7b-80e110537310';
  assert.equal(existing.productUuid, writes[0].productUuid);
  const legacy = Listing.hydrate({_id: writes[0]._id, title: 'Legacy title', slug: 'legacy-slug'});
  await legacy.validate();
  assert.equal(legacy.productUuid, undefined);
  assert.equal(legacy.slug, 'legacy-slug');
  assert.equal((await post()).status, 201);
  assert.notEqual(writes[0].productUuid, writes[1].productUuid);
  assert.equal(indexCalls, 2);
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
    async createIndex() { ++indexes; return 'listing_product_uuid_unique'; },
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
