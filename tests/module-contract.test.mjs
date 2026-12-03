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
