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

test('a fresh public build starts without data and refuses to use a different database', async () => {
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
  const databaseEnv = { ...env, MONGODB_URI: 'mongodb://localhost/sanjusk' };
  assert.throws(() => configureSharedDatabase(databaseEnv, DatabaseClient, true), /select the sanjusk_fresh database/);
  assert.equal(databaseEnv.DATABASE_URL, undefined);
  databaseEnv.MONGODB_URI = 'mongodb://localhost/sanjusk_fresh';
  assert.equal(configureSharedDatabase(databaseEnv, DatabaseClient, true).databaseName, 'sanjusk_fresh');

  const response = {
    writeHead(status) { assert.equal(status, 200); },
    end(body) { assert.deepEqual(JSON.parse(body), { items: [], page: 1, total: 0, hasMore: false, nextPage: null }); },
  };
  emptyStore({ method: 'GET', url: '/api/listings?paged=1' }, response);
});

import { createDatabaseReadiness, sendProductionHealth } from '../unified/production-health.mjs';

async function health(databaseReady, method = 'GET') {
  const response = {
    writeHead(status, headers) { this.status = status; this.headers = headers; },
    end(body) { this.body = body; },
  };
  await sendProductionHealth({ method }, response, {
    databaseReady, mode: 'fresh', env: { RENDER: '1', MONGODB_URI: 'private connection string' },
  });
  return response;
}

test('production health requires a successful ping and does not disclose connection data', async () => {
  const ok = await health(createDatabaseReadiness(async () => ({ ok: 1 })));
  assert.equal(ok.status, 200);
  assert.equal(JSON.parse(ok.body).database, 'ready');
  assert.equal(ok.headers['Cache-Control'], 'no-store, max-age=0');
  for (const ready of [undefined, createDatabaseReadiness(() => { throw new Error('private driver error'); })]) {
    const failed = await health(ready);
    assert.equal(failed.status, 503);
    assert.equal(JSON.parse(failed.body).database, 'unavailable');
    assert.doesNotMatch(failed.body, /private/);
  }
  const head = await health(undefined, 'HEAD');
  assert.equal(head.status, 503);
  assert.equal(head.body, undefined);
});

test('slow probes fail quickly, share the same driver operation, and recover', async () => {
  let resolvePing;
  let calls = 0;
  const check = createDatabaseReadiness(() => {
    calls++;
    return calls === 1 ? new Promise(resolve => { resolvePing = resolve; }) : Promise.resolve();
  }, 10);
  assert.deepEqual(await Promise.all([check(), check()]), [false, false]);
  assert.equal(calls, 1);
  resolvePing();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(await check(), true);
  assert.equal(calls, 2);
});

test('customer live-edit links only advertise the restricted text editor', () => {
  const preview = read('modules/einvite/src/app/preview/[themeSlug]/page.tsx');
  assert.match(preview, /if \(!theme \|\| !theme.isPublished \|\| theme.type !== "WEBSITE"\) notFound\(\)/);
  const cta = preview.match(/<StartLiveInvitationButton\b[\s\S]*?<\/StartLiveInvitationButton>/)?.[0];
  assert.ok(cta);
  assert.match(cta, /themeSlug=\{theme.slug\}/);
  assert.match(cta, /Live edit text/);
  assert.doesNotMatch(cta, /fromSlug/);
  assert.match(read('modules/einvite/src/components/guest/start-live-invitation-button.tsx'),
    /themeSlug && !fromSlug \? "text=1" : "edit=1"/);

  const pdf = read('modules/einvite/src/app/wedding-pdfs/[id]/page.tsx');
  assert.match(pdf, /template.pages.some\(page => page.placeholders.some\(editable\)\)/);
  assert.match(pdf, /href="#personalise"[^>]*>\{hasEditableText \? "Live edit text" : "View and download PDF"\}/);

  assert.match(read('unified/calendar-entry.jsx'), /href=\{current.href \+ '&edit=1'\}>Live edit text<\/a>/);
  assert.match(read('unified/calendar-page.jsx'), /edit === '1' && catalogue\) return <PublicCalendarEditor/);
});

test('public Calendar requires a current review before exposing the explicit WhatsApp handoff',()=>{
 const source=read('unified/public-calendar-editor.jsx');
 assert.equal((source.match(/https:\/\/wa\.me/g)||[]).length,1);
 assert.match(source, /reviewedDraft\?\.key === reviewKey \? reviewedDraft\.summary : null/);
 assert.match(source,/\{review \? <>[\s\S]*?encodeURIComponent\(review\.message\)[\s\S]*?Open WhatsApp[\s\S]*?<\/\> : <>[\s\S]*?setReviewedDraft\(\{ key: reviewKey, summary: preview \}\)\}>Review request/);
 assert.match(source,/Back to editing[\s\S]*?setReviewedDraft\(null\)/);
 assert.match(source,/aria-label="Calendar page"/);
 assert.doesNotMatch(source,/customer\/order|window\.location|fetch\(/);
});

test('SK_DATABASE_NAME selects the database without exposing or changing credentials', async () => {
  const { configureSharedDatabase, withDatabaseName } = await import('../unified/shared-database.mjs');
  const cases = [
    ['mongodb+srv://u:p%2Fw@cluster0.abc.mongodb.net/sanjusk_fresh?retryWrites=true&w=majority', 'mongodb+srv://u:p%2Fw@cluster0.abc.mongodb.net/sanjusk?retryWrites=true&w=majority'],
    ['mongodb+srv://u:p@cluster0.abc.mongodb.net/?retryWrites=true', 'mongodb+srv://u:p@cluster0.abc.mongodb.net/sanjusk?retryWrites=true'],
    ['mongodb+srv://u:p@cluster0.abc.mongodb.net', 'mongodb+srv://u:p@cluster0.abc.mongodb.net/sanjusk'],
    ['mongodb://h1:27017,h2:27017/old?replicaSet=rs0', 'mongodb://h1:27017,h2:27017/sanjusk?replicaSet=rs0'],
    ['mongodb://localhost/sanjusk_fresh', 'mongodb://localhost/sanjusk'],
  ];
  for (const [from, to] of cases) assert.equal(withDatabaseName(from, 'sanjusk'), to);
  assert.throws(() => withDatabaseName('mongodb://localhost/x', 'bad name'), /not a valid database name/);

  class DatabaseClient {
    constructor(uri) { this.options = { dbName: uri.replace(/^.*?:\/\/[^/]*\/?/, '').split('?')[0] || 'test' }; }
  }
  const env = { MONGODB_URI: 'mongodb+srv://u:p@cluster0.abc.mongodb.net/sanjusk_fresh?w=majority', SK_DATABASE_NAME: 'sanjusk' };
  const { databaseName } = configureSharedDatabase(env, DatabaseClient, true);
  assert.equal(databaseName, 'sanjusk');
  for (const key of ['MONGODB_URI', 'DATABASE_URL', 'MONGO_URI', 'SK_SNAPSHOT_URI']) {
    assert.equal(env[key], 'mongodb+srv://u:p@cluster0.abc.mongodb.net/sanjusk?w=majority');
  }
  assert.equal(env.MONGODB_DB, 'sanjusk');
  assert.throws(() => configureSharedDatabase({ MONGODB_URI: 'mongodb://h/x', SK_DATABASE_NAME: 'a/b' }, DatabaseClient, true), /not a valid database name/);
});
