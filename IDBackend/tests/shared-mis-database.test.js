import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import mongoose from 'mongoose';
import { webCollection, collectionPrefix, prefixedDb, assertSafeDatabase, refuseInSharedMode } from '../utils/collectionPrefix.mjs';
import { copyWebsiteIntoMis, targetName } from '../utils/copyWebsiteIntoMis.mjs';
import { dbErrorText } from '../utils/dbErrorText.mjs';
import { ensurePlatformDatabase, PLATFORM_COLLECTIONS } from '../platform/collections.js';
import { configureSharedDatabase } from '../../unified/shared-database.mjs';

const ON = { SK_COLLECTION_PREFIX: 'web_' };
// Collections MIS Both already uses that the website also uses by default.
const MIS_CLASHES = ['users', 'customers', 'orders', 'accounts', 'messages', 'autoreplies', 'usergroups', 'production_jobs'];

test('prefix is off by default and only web_ is allowed', () => {
  assert.equal(collectionPrefix({}), '');
  assert.equal(webCollection('users', {}), 'users');
  assert.equal(webCollection('users', ON), 'web_users');
  assert.equal(webCollection('web_users', ON), 'web_users');
  assert.throws(() => collectionPrefix({ SK_COLLECTION_PREFIX: 'mis_' }), /empty or web_/);
});

test('every website model uses a web_ collection in shared mode and is unchanged otherwise', () => {
  const files = readdirSync(new URL('../models/', import.meta.url)).filter((f) => f.endsWith('.js'));
  const script = `const names=[];for(const f of ${JSON.stringify(files)}){const m=await import('./models/'+f);names.push(m.default.collection.collectionName)}console.log(JSON.stringify(names))`;
  const run = (env) => JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', script],
    { cwd: new URL('..', import.meta.url), env: { ...process.env, SK_COLLECTION_PREFIX: '', ...env } }).toString());
  const shared = run(ON);
  const plain = run({});
  assert.equal(shared.length, files.length);
  assert.ok(shared.every((n) => n.startsWith('web_')), shared.join());
  assert.ok(!shared.some((n) => MIS_CLASHES.includes(n)));
  assert.deepEqual(shared, plain.map((n) => 'web_' + n));
  assert.ok(plain.includes('users') && plain.includes('listings'));
});

function fakeDb(name = 'MISSK') {
  const store = new Map();
  const writes = [];
  const col = (n) => {
    if (!store.has(n)) store.set(n, []);
    const rows = store.get(n);
    const match = (f, d) => !f._id || (f._id.$in ? f._id.$in.map(String).includes(String(d._id)) : String(f._id) === String(d._id));
    return {
      countDocuments: async () => rows.length,
      find: (f = {}) => {
        const list = rows.filter((d) => match(f, d));
        const cursor = { batchSize: () => cursor, toArray: async () => list.map((d) => ({ ...d })),
          async *[Symbol.asyncIterator]() { yield* list; } };
        return cursor;
      },
      insertMany: async (docs) => { writes.push(n); rows.push(...docs); return { insertedCount: docs.length }; },
      createIndex: async (key) => { writes.push(n + ':index'); return Object.keys(key).join('_'); },
    };
  };
  return {
    databaseName: name, store, writes,
    collection: col,
    createCollection: async (n) => { writes.push(n + ':create'); store.set(n, store.get(n) || []); },
    listCollections: () => ({ toArray: async () => [...store.keys()].map((n) => ({ name: n })) }),
    dropDatabase: async () => { throw Error('should be blocked before reaching the driver'); },
  };
}

test('prefixed Db renames collections and blocks destructive calls', async () => {
  const db = fakeDb();
  const p = prefixedDb(db, ON);
  await p.createCollection('listings');
  assert.ok(db.store.has('web_listings'));
  assert.equal(prefixedDb(p, ON), p);
  assert.throws(() => p.dropDatabase(), /blocked/);
  assert.equal(prefixedDb(db, {}), db);
});

test('a non-website database is refused unless the prefix is on', () => {
  assert.doesNotThrow(() => assertSafeDatabase('sanjusk', {}));
  assert.throws(() => assertSafeDatabase('MISSK', {}), /SK_COLLECTION_PREFIX=web_/);
  assert.doesNotThrow(() => assertSafeDatabase('MISSK', ON));
  assert.throws(() => refuseInSharedMode('tool', ON), /cannot run/);
  const { MongoClient } = mongoose.mongo;
  const uri = 'mongodb+srv://u:p@cluster0.abc.mongodb.net/anything?w=majority';
  assert.throws(() => configureSharedDatabase({ SK_SHARED_DATABASE_URI: uri, SK_DATABASE_NAME: 'MISSK' }, MongoClient), /not a website database/);
  assert.equal(configureSharedDatabase({ SK_SHARED_DATABASE_URI: uri, SK_DATABASE_NAME: 'MISSK', ...ON }, MongoClient).databaseName, 'MISSK');
});

test('platform initialisation creates only web_ collections in shared mode', async () => {
  const db = fakeDb();
  const saved = process.env.SK_COLLECTION_PREFIX;
  process.env.SK_COLLECTION_PREFIX = 'web_';
  try {
    const report = await ensurePlatformDatabase(prefixedDb(db, ON), { expectedName: 'MISSK' });
    assert.equal(report.length, PLATFORM_COLLECTIONS.length);
    assert.ok(db.writes.every((w) => w.startsWith('web_')), db.writes.join());
    // Running again creates nothing new.
    const again = await ensurePlatformDatabase(prefixedDb(db, ON), { expectedName: 'MISSK' });
    assert.ok(again.every((r) => !r.created));
  } finally {
    if (saved === undefined) delete process.env.SK_COLLECTION_PREFIX; else process.env.SK_COLLECTION_PREFIX = saved;
  }
});

test('website copy is dry-run by default, insert-only, web_ only and repeat-safe', async () => {
  const source = fakeDb('sanjusk');
  source.store.set('users', [{ _id: 'a', name: 'admin' }]);
  source.store.set('listings', [{ _id: 1 }, { _id: 2 }]);
  const target = fakeDb('MISSK');
  target.store.set('users', [{ _id: 'mis-staff' }]);

  const dry = await copyWebsiteIntoMis({ source, target });
  assert.deepEqual(dry.collections.map((r) => [r.target, r.toCopy]), [['web_listings', 2], ['web_users', 1]]);
  assert.deepEqual(target.writes, []);

  await copyWebsiteIntoMis({ source, target, apply: true });
  assert.deepEqual(target.store.get('web_users'), [{ _id: 'a', name: 'admin' }]);
  assert.deepEqual(target.store.get('users'), [{ _id: 'mis-staff' }]);
  assert.ok(target.writes.every((w) => w.startsWith('web_')));

  const again = await copyWebsiteIntoMis({ source, target, apply: true });
  assert.ok(again.collections.every((r) => r.inserted === 0 && r.toCopy === 0));
  assert.equal(targetName('web_x'), 'web_x');
  await assert.rejects(copyWebsiteIntoMis({ source, target: source }), /different databases/);
});

test('an Atlas limit during the copy is reported per collection, not hidden as 0 inserted', async () => {
  const source = fakeDb('sanjusk');
  source.store.set('roles', [{ _id: 'r1' }, { _id: 'r2' }]);
  source.store.set('users', [{ _id: 'a' }]);
  const target = fakeDb('MISSK');
  const original = target.collection;
  const atlas = Object.assign(new Error('cannot create a new collection -- already using 511 collections of 500'), { name: 'MongoServerError', code: 8000, codeName: 'AtlasError' });
  target.collection = (n) => ({ ...original(n), insertMany: async () => { throw atlas; } });
  const report = await copyWebsiteIntoMis({ source, target, apply: true });
  assert.equal(report.failed, 2);
  assert.ok(report.collections.every((r) => r.inserted === 0 && /8000 \(AtlasError\).*511 collections of 500.*collection limit/.test(r.error)));

  // Duplicates from an earlier run are still fine.
  const dup = Object.assign(new Error('E11000'), { code: 11000, writeErrors: [{ code: 11000 }], result: { insertedCount: 0 } });
  const target2 = fakeDb('MISSK');
  const original2 = target2.collection;
  target2.collection = (n) => ({ ...original2(n), insertMany: async () => { throw dup; } });
  assert.equal((await copyWebsiteIntoMis({ source, target: target2, apply: true })).failed, 0);
});

test('database error text names the real cause and hides connection details', () => {
  const text = dbErrorText(Object.assign(new Error('connect failed mongodb+srv://user:secret@cluster0.abcd.mongodb.net/MISSK over quota user:secret@x'), { name: 'MongoServerError', code: 8000 }));
  assert.ok(!/secret|abcd|cluster0/.test(text), text);
  assert.match(text, /^MongoServerError 8000: /);
  assert.match(dbErrorText(Object.assign(new Error('you are over your space quota, using 513 MB of 512 MB'), { code: 8000 })), /storage limit/);
});
