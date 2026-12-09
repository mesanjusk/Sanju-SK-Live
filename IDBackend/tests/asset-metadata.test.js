import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ASSET_LIBRARY_PROJECTION, ASSET_QUERY_TIMEOUT_MS, AssetMetadataError, activeLibraryFilter,
  editPublicAssetMetadata, libraryMetadataView, parseAssetLibraryQuery, parseAssetMetadataPatch,
} from '../utils/assetMetadata.js';

const id = 'a'.repeat(64);
const version = 1712345678;
const originals = { originalUrl: 'https://res.cloudinary.com/example/image/upload/v1712345678/art.png', version, provider: 'cloudinary' };

test('the default listing remains public, active and image-only; types and exact logical filters are explicit', () => {
  assert.deepEqual(parseAssetLibraryQuery(), {
    filter: { provider: 'cloudinary', visibility: 'public', status: 'active', resourceType: 'image' },
    page: 1, skip: 0, limit: 41,
  });
  const { filter, page, skip } = parseAssetLibraryQuery({
    q: '.* Test', type: 'all', folder: ' Wedding / Invitation ', tag: ' Floral ',
    source: 'wedding-pdf', page: '2',
  });
  assert.deepEqual(filter.resourceType, { $in: ['image', 'video', 'audio'] });
  assert.deepEqual(filter.name, { $regex: '\\.\\* Test', $options: 'i' });
  assert.equal(filter.folderKey, 'wedding/invitation');
  assert.equal(filter.tagKeys, 'floral');
  assert.equal(filter.source, 'wedding-pdf');
  assert.equal(page, 2);
  assert.equal(skip, 40);
  assert.deepEqual(parseAssetLibraryQuery({ folder: '/' }).filter.folderKey, { $in: [null, ''] });
  assert.equal(parseAssetLibraryQuery({ type: 'video' }).filter.resourceType, 'video');
  assert.equal(parseAssetLibraryQuery({ type: 'audio' }).filter.resourceType, 'audio');
  assert.equal(parseAssetLibraryQuery({ page: '9999999999' }).page, 1000);
  assert.throws(() => parseAssetLibraryQuery({ tag: { $ne: 'private' } }), AssetMetadataError);
  assert.throws(() => parseAssetLibraryQuery({ type: 'private' }), AssetMetadataError);
});

test('metadata normalization keeps original provider fields strictly read-only', () => {
  assert.deepEqual(parseAssetMetadataPatch({
    expectedRevision: 0, name: '  Floral  Artwork ', folder: 'Invitation/शादी', tags: ['Floral', 'floral', 'शादी'],
  }), {
    expectedRevision: 0, set: {
      name: 'Floral Artwork', folder: 'Invitation/शादी', folderKey: 'invitation/शादी',
      tags: ['Floral', 'शादी'], tagKeys: ['floral', 'शादी'],
    },
  });
  assert.deepEqual(parseAssetMetadataPatch({ expectedRevision: 0, folder: '', tags: [] }).set, {
    folder: '', folderKey: '', tags: [], tagKeys: [],
  });
  for (const bad of [
    { expectedRevision: 0, originalUrl: 'https://example.org' },
    { expectedRevision: 0, status: 'archived' }, { expectedRevision: 0, visibility: 'private' },
    { expectedRevision: -1, name: 'A' }, { expectedRevision: '0', name: 'A' },
    { expectedRevision: 0, folder: 'a/../b' }, { expectedRevision: 0, tags: ['__\u0000a'] },
    { expectedRevision: 0, name: 'A'.repeat(181) }, { expectedRevision: 0 },
  ]) assert.throws(() => parseAssetMetadataPatch(bad), AssetMetadataError);
  assert.deepEqual(libraryMetadataView(originals), {
    provider: 'cloudinary', version, resourceType: 'image', duration: null,
    folder: '', tags: [], source: '', metadataRevision: 0,
  });
  for (const field of ['providerAssetId', 'publicId', 'checksum', 'folderKey', 'tagKeys']) {
    assert.equal(ASSET_LIBRARY_PROJECTION[field], undefined);
  }
});

test('metadata updates use an atomic revision on public active records and never update originals', async () => {
  const now = new Date(2026, 0, 1);
  const coll = {
    async findOneAndUpdate(filter, update, options) {
      assert.deepEqual(filter, { _id: id, ...activeLibraryFilter(), $or: [
        { metadataRevision: { $exists: false } }, { metadataRevision: 0 },
      ] });
      assert.deepEqual(update, {
        $set: { name: 'New label', metadataUpdatedAt: now }, $inc: { metadataRevision: 1 },
      });
      assert.equal(options.returnDocument, 'after');
      assert.equal(options.includeResultMetadata, false);
      assert.equal(options.maxTimeMS, ASSET_QUERY_TIMEOUT_MS);
      return { _id: id, ...originals, name: 'New label', metadataRevision: 1 };
    },
  };
  const result = await editPublicAssetMetadata(coll, id, { expectedRevision: 0, name: 'New label' }, now);
  assert.equal(result.status, 200);
  assert.equal(result.asset.originalUrl, originals.originalUrl);
  assert.equal(result.asset.version, version);
  await assert.rejects(editPublicAssetMetadata(coll, '$ne', { expectedRevision: 0, name: 'label' }), AssetMetadataError);
});

test('a stale revision reports conflict without disclosing whether a private asset exists', async () => {
  let appearsInPublicLibrary = true;
  const coll = {
    async findOneAndUpdate(filter) {
      assert.equal(filter.metadataRevision, 2);
      assert.equal(filter.visibility, 'public');
      return null;
    },
    async findOne(filter, options) {
      assert.deepEqual(filter, { _id: id, ...activeLibraryFilter() });
      assert.deepEqual(options.projection, { _id: 1 });
      return appearsInPublicLibrary ? { _id: id } : null;
    },
  };
  const request = { expectedRevision: 2, name: 'Existing label' };
  assert.deepEqual(await editPublicAssetMetadata(coll, id, request), { status: 409 });
  appearsInPublicLibrary = false;
  assert.deepEqual(await editPublicAssetMetadata(coll, id, request), { status: 404 });
});
