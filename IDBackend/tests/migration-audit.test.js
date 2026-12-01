import test from 'node:test';
import assert from 'node:assert/strict';
import { auditCollection, auditMigration } from '../utils/migration-audit.mjs';

const EJSON = JSON;
const collection = (docs, index = { category: 1, name: 1 }) => ({
  find: () => docs,
  indexes: async () => [{ name: 'category_name', key: index }],
});

test('compares drift by ID, ignores field order and detects compound index order changes', async () => {
  const source = collection([{ _id: 1, a: 1, b: 2 }, { _id: 2, a: 2 }, { _id: 3 }]);
  const target = collection([{ b: 2, a: 1, _id: 1 }, { _id: 2, a: 1 }, { _id: 4 }], { name: 1, category: 1 });
  assert.deepEqual(await auditCollection(source, target, EJSON), {
    sourceCount: 3, targetCount: 3, sourceOnly: 1, changed: 1, targetOnly: 1,
    indexDifferences: ['category_name'],
  });
});

test('namespaces Einvite destinations and declines unowned collisions', async () => {
  const metadata = {
    findOne: async ({ _id }) => _id === 'snapshot:einvite'
      ? { state: 'snapshot_verified', summary: [{ collection: 'einvite_users' }] }
      : null,
    find: () => ({ toArray: async () => [] }),
  };
  const db = names => ({
    listCollections: () => ({ toArray: async () => names.map(name => ({ name, type: 'collection' })) }),
    collection: name => name === '__sk_migration_manifest' ? metadata : collection([{ _id: 1 }]),
  });
  const audit = await auditMigration({
    owner: 'einvite', EJSON,
    source: db(['users', 'themes']),
    target: { ...db(['users', 'einvite_users', 'einvite_themes']), databaseName: 'sanjusk' },
  });
  assert.equal(audit.snapshotVerified, true);
  assert.equal(audit.matches, false);
  assert.deepEqual(audit.collections.map(row => row.collection), ['einvite_themes', 'einvite_users']);
  assert.equal(audit.collections[0].issue, 'unconfirmed ownership');
  assert.equal(audit.collections[1].sourceCount, 1);
  assert.equal(audit.collections[1].changed, 0);
});

test('reports duplicate candidates without exposing values or grouping distinct records by name', async () => {
  const documents = [
    { _id: 1, name: 'Same name', email: 'person@example.test' },
    { _id: 2, email: 'person@example.test', name: 'Same name' },
    { _id: 3, name: 'Same name', email: 'other@example.test' },
    { _id: 4, name: 'Renamed', email: ' Person@example.test ' },
    { _id: 5 },
    { _id: 6 },
  ];
  const audit = await auditCollection(collection(documents), null, EJSON, { identityField: 'email' });
  assert.deepEqual(audit.duplicateCandidates, {
    source: {
      identicalPayload: { groups: 1, additionalRecords: 1 },
      businessKey: { field: 'email', groups: 1, additionalRecords: 2 },
    },
    target: {
      identicalPayload: { groups: 0, additionalRecords: 0 },
      businessKey: { field: 'email', groups: 0, additionalRecords: 0 },
    },
  });
  assert.doesNotMatch(JSON.stringify(audit.duplicateCandidates), /@example\.test|Same name/);
});
