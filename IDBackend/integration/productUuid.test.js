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
  const requestDDL = t.mock.method(Listing.collection, 'createIndex', async () => {
    throw new Error('request handler must not attempt DDL');
  });
  t.mock.method(Listing.collection, 'listIndexes', () => ({
    async toArray() {
      return ++indexCalls === 1 ? [] : [{key: {productUuid: 1}, ...productUuidIndexOptions}];
    },
  }));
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
  assert.equal(requestDDL.mock.callCount(), 0);
});
