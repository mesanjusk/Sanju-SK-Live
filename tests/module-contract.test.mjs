import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync,existsSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('consolidated sources contain real module entrypoints and schemas',()=>{const m=JSON.parse(read('modules/sources.json'));assert.equal(m.schemaVersion,1);for(const [name,module] of Object.entries(m.modules)){assert.match(module.commit,/^[a-f0-9]{40}$/);assert.ok(existsSync(new URL('../'+module.path+'/package.json',import.meta.url)));}assert.ok(read('modules/calendar/lib/print.mjs').includes('duplexPlan'));assert.ok(read('modules/einvite/prisma/schema.prisma').includes('model Invitation'));assert.ok(read('modules/einvite/prisma/schema.prisma').includes('model Rsvp'));});
test('do not conflate website and invitation users',()=>{assert.ok(read('modules/einvite/prisma/schema.prisma').includes('@@map("users")'));assert.ok(read('IDBackend/models/User.js').includes('User_name'));});

test('build and runtime modes cannot switch a preview build to embedded production', async () => {
  const { buildMode, validateRuntime } = await import('../unified/runtime-mode.mjs');
  assert.equal(buildMode({}), 'preview');
  assert.throws(() => buildMode({ NEXT_PUBLIC_SK_PREVIEW: '1', NEXT_PUBLIC_SK_STORE_EMBEDDED: '1' }), /cannot enable preview/);
  assert.equal(validateRuntime('preview', {}), 'preview');
  assert.throws(() => validateRuntime('preview', { SK_STORE_RUNTIME: 'embedded' }), /does not match/);
  assert.throws(() => validateRuntime('embedded', { SK_STORE_RUNTIME: 'embedded', JWT_SECRET: 'local fixture' }), /APP_SECRET, AUTH_SECRET/);
});

test('a fresh public build starts without data and refuses to use the old database', async () => {
  const { buildMode, validateRuntime } = await import('../unified/runtime-mode.mjs');
  const { configureSharedDatabase } = await import('../unified/shared-database.mjs');
  const { emptyStore } = await import('../unified/empty-store.mjs');
  const env = { NEXT_PUBLIC_SK_FRESH_START: '1', SK_STORE_RUNTIME: 'fresh' };
  assert.equal(buildMode(env), 'fresh');
  assert.equal(validateRuntime('fresh', env), 'fresh');
  assert.throws(() => validateRuntime('preview', env), /does not match/);

  class DatabaseClient {
    constructor(uri) { this.options = { dbName: new URL(uri).pathname.slice(1) }; }
  }
  const databaseEnv = { ...env, SK_FRESH_DATABASE_URI: 'mongodb://localhost/sanjusk' };
  assert.throws(() => configureSharedDatabase(databaseEnv, DatabaseClient, true), /sanjusk_fresh/);
  assert.equal(databaseEnv.DATABASE_URL, undefined);
  databaseEnv.SK_FRESH_DATABASE_URI += '_fresh';
  assert.equal(configureSharedDatabase(databaseEnv, DatabaseClient, true).databaseName, 'sanjusk_fresh');

  const response = {
    writeHead(status) { assert.equal(status, 200); },
    end(body) { assert.deepEqual(JSON.parse(body), { items: [], page: 1, total: 0, hasMore: false, nextPage: null }); },
  };
  emptyStore({ method: 'GET', url: '/api/listings?paged=1' }, response);
});
