import test from 'node:test';
import assert from 'node:assert/strict';
import { initializeDatabase, adminConfig } from '../platform/initialize.js';
import { PLATFORM_COLLECTIONS } from '../platform/collections.js';
import { fakeDb } from './helpers/fakeDb.js';

// Stand-in for the Users model: enough for exists/validate/collection.updateOne.
function fakeUsers(db) {
  const collection = db.collection('users');
  return class User {
    constructor(fields) { Object.assign(this, fields); this._id = 'id-' + fields.Mobile_number; }
    static collection = {
      async updateOne(filter, update) {
        if (await collection.findOne(filter)) return { upsertedCount: 0 };
        await collection.insertOne({ ...update.$setOnInsert });
        return { upsertedCount: 1 };
      },
    };
    static async exists(filter) { return Boolean(await collection.findOne(filter)); }
    async validate() {}
    toObject() { return { ...this }; }
  };
}

const env = { SK_ADMIN_NAME: 'Owner', SK_ADMIN_MOBILE: '9876543210', SK_ADMIN_PASSWORD: 'a-long-owner-password' };

test('initialisation creates everything once, then changes nothing', async () => {
  const db = fakeDb('sanjusk');
  const User = fakeUsers(db);
  const indexed = [];
  const models = [{ createIndexes: async () => indexed.push(1) }];
  const deps = { db, models, User, hashUserPassword: p => 'scrypt$hashed$' + p.length, expectedName: 'sanjusk', env };

  const first = await initializeDatabase(deps);
  assert.equal(first.database, 'sanjusk');
  // 'users' already exists (the Users stand-in opened it); every other collection is new.
  assert.equal(first.collectionsCreated.length, PLATFORM_COLLECTIONS.length - 1);
  assert.ok(!first.collectionsCreated.includes('users'));
  assert.equal(first.administratorCreated, true);
  assert.equal(first.counts.products, 0);
  assert.equal(db.collection('roles').docs.length, 8);
  // Summary is safe to log: no password, hash or mobile number.
  assert.doesNotMatch(JSON.stringify(first), /9876543210|long-owner|scrypt/);

  const second = await initializeDatabase(deps);
  assert.deepEqual(second.collectionsCreated, []);
  assert.equal(second.administratorCreated, false);
  assert.equal(db.collection('users').docs.length, 1);
  assert.equal(db.collection('roles').docs.length, 8);
  assert.equal(indexed.length, 2);
});

test('refuses the wrong database and weak administrator settings', async () => {
  const db = fakeDb('sanjusk_fresh');
  await assert.rejects(initializeDatabase({ db, models: [], User: fakeUsers(db), hashUserPassword: String, expectedName: 'sanjusk', env: {} }), /Refusing to initialise/);
  assert.equal(adminConfig({}), null);
  assert.throws(() => adminConfig({ ...env, SK_ADMIN_PASSWORD: 'short' }), /16\+/);
  assert.throws(() => adminConfig({ ...env, SK_ADMIN_MOBILE: '12345' }), /mobile/);
});
