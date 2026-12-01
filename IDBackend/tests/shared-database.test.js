import assert from 'node:assert/strict';
import test from 'node:test';
import mongoose from 'mongoose';
import { configureSharedDatabase } from '../../unified/shared-database.mjs';

const { MongoClient } = mongoose.mongo;

test('all mounted modules receive the same explicitly selected database', () => {
  const uri = 'mongodb://mongo1:27017,mongo2:27017/sanjusk?replicaSet=rs0&authSource=admin';
  const environment = {
    SK_SHARED_DATABASE_URI: uri,
    MONGO_URI: 'mongodb://localhost/old_website',
    MONGODB_URI: 'mongodb://localhost/old_calendar',
    MONGODB_DB: 'old_calendar',
    DATABASE_URL: 'mongodb://localhost/old_invitations',
  };

  assert.deepEqual(configureSharedDatabase(environment, MongoClient), { uri, databaseName: 'sanjusk' });
  assert.equal(environment.MONGODB_DB, 'sanjusk');
  for (const key of ['MONGO_URI', 'MONGODB_URI', 'DATABASE_URL', 'SK_SNAPSHOT_URI']) {
    assert.equal(environment[key], uri);
  }
});

test('missing, malformed and non-sanjusk URIs fail before setting other environment variables', () => {
  const cases = [
    [undefined, /Set SK_SHARED_DATABASE_URI/],
    ['https://name:example-password@example.test', /not a valid MongoDB connection string/],
    ['mongodb://localhost/?authSource=sanjusk', /explicitly select the sanjusk database/],
    ['mongodb://localhost/old_calendar', /explicitly select the sanjusk database/],
  ];
  for (const [uri, expected] of cases) {
    const environment = { SK_SHARED_DATABASE_URI: uri, MONGO_URI: 'mongodb://localhost/unchanged' };
    assert.throws(() => configureSharedDatabase(environment, MongoClient), error => {
      assert.match(error.message, expected);
      assert.doesNotMatch(error.message, /example-password/);
      return true;
    });
    assert.deepEqual(environment, { SK_SHARED_DATABASE_URI: uri, MONGO_URI: 'mongodb://localhost/unchanged' });
  }
});
