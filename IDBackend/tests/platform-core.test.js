import test from 'node:test';
import assert from 'node:assert/strict';
import { PERMISSIONS, can, effectivePermissions, parsePermissionChange } from '../platform/permissions.js';
import { ensurePlatformDatabase, platformCounts, PLATFORM_COLLECTIONS } from '../platform/collections.js';
import { applyCustomerEdits, customerFields, designAssetUuids, designHash, normalizeDesign } from '../platform/designDocument.js';
import { canMoveOrder, stagesFor } from '../utils/orderLifecycle.js';
import { fakeDb } from './helpers/fakeDb.js';
import { PHOTO, weddingCard } from './helpers/designFixture.js';

// ---------------------------------------------------------------- permissions
test('admin has every permission; inactive accounts have none', () => {
  assert.equal(effectivePermissions({ role: 'admin' }).size, PERMISSIONS.length);
  assert.equal(effectivePermissions({ role: 'admin', isActive: false }).size, 0);
  assert.equal(effectivePermissions({ role: 'nonsense' }).size, 0);
});

test('roles, legacy flags, grants and denies combine server-side', () => {
  assert.equal(can({ role: 'designer' }, 'designs.edit'), true);
  assert.equal(can({ role: 'designer' }, 'payments.manage'), false);
  assert.equal(can({ role: 'production' }, 'production.print'), true);
  // Legacy 'staff' role maps to production staff.
  assert.equal(can({ role: 'staff' }, 'production.print'), true);
  // Existing accounts keep working through their legacy flags.
  assert.equal(can({ role: 'viewer', permissions: { canManageProducts: true } }, 'products.edit'), true);
  assert.equal(can({ role: 'designer', grants: ['ai.generate'] }, 'ai.generate'), true);
  assert.equal(can({ role: 'manager', denies: ['payments.manage'] }, 'payments.manage'), false);
  assert.throws(() => can({ role: 'admin' }, 'made.up'), /Unknown permission/);
});

test('permission changes reject unknown keys and the customer role', () => {
  assert.deepEqual(parsePermissionChange({ role: 'designer', grants: ['ai.generate', 'ai.generate'] }), { role: 'designer', grants: ['ai.generate'], denies: [] });
  assert.throws(() => parsePermissionChange({ role: 'designer', grants: ['root'] }), /Unknown permission/);
  assert.throws(() => parsePermissionChange({ role: 'customer' }), /staff role/);
});

// ---------------------------------------------------------------- collections
test('database initialisation is repeat-safe and refuses the wrong database', async () => {
  const db = fakeDb('sanjusk_fresh');
  const first = await ensurePlatformDatabase(db, { expectedName: 'sanjusk_fresh' });
  assert.equal(first.length, PLATFORM_COLLECTIONS.length);
  assert.ok(first.every(r => r.created));
  const second = await ensurePlatformDatabase(db, { expectedName: 'sanjusk_fresh' });
  assert.ok(second.every(r => !r.created));
  await assert.rejects(ensurePlatformDatabase(fakeDb('test'), { expectedName: 'sanjusk_fresh' }), /Refusing to initialise/);
});

test('every logical entity maps to exactly one collection with a UUID', () => {
  const names = PLATFORM_COLLECTIONS.map(c => c.name);
  assert.equal(new Set(names).size, names.length);
  for (const logical of ['products', 'media_assets', 'design_templates', 'design_documents', 'design_revisions', 'orders', 'customers', 'users', 'production_jobs']) {
    assert.ok(PLATFORM_COLLECTIONS.find(c => c.logical === logical)?.uuid, logical + ' has a UUID field');
  }
});

test('empty database counts are zero, not errors', async () => {
  const counts = await platformCounts(fakeDb());
  assert.ok(Object.values(counts).every(v => v === 0));
});

// ------------------------------------------------------------ design document
test('designs normalise, hash stably and list their media assets', () => {
  const a = normalizeDesign(weddingCard());
  const b = normalizeDesign(structuredClone(weddingCard()));
  assert.equal(designHash(a), designHash(b));
  assert.deepEqual(designAssetUuids(a), [PHOTO]);
  assert.equal(customerFields(a).length, 1);
  assert.equal(a.pages[0].layers[1].script, 'latin');
});

test('designs reject URLs, unknown fields, duplicate ids and unsafe text', () => {
  const urlImage = weddingCard();
  urlImage.pages[0].layers[0].assetUuid = 'https://evil.example/x.png';
  assert.throws(() => normalizeDesign(urlImage), /media asset UUID/);
  const extra = weddingCard(); extra.pages[0].layers[0].onclick = 'x';
  assert.throws(() => normalizeDesign(extra), /unsupported fields/);
  const dup = weddingCard(); dup.pages[0].layers[2].id = 'logo';
  assert.throws(() => normalizeDesign(dup), /unique/);
  const ctrl = weddingCard(); ctrl.pages[0].layers[1].text = 'a\u0000b';
  assert.throws(() => normalizeDesign(ctrl), /Text is invalid/);
  const policy = weddingCard(); policy.pages[0].layers[2].customer = { editable: true, fields: ['text'] };
  assert.throws(() => normalizeDesign(policy), /cannot edit/);
});

test('customers can change only permitted properties within the offered choices', () => {
  const template = normalizeDesign(weddingCard());
  const edited = applyCustomerEdits(template, { names: { text: 'राहुल ♥ प्रिया', fontFamily: 'Noto Sans Devanagari', fill: '#7a1f5c', fontSize: 30 } });
  const names = edited.pages[0].layers[1];
  assert.equal(names.text, 'राहुल ♥ प्रिया');
  assert.equal(names.script, 'devanagari');
  // Everything else is untouched.
  assert.deepEqual(edited.pages[0].layers[0], template.pages[0].layers[0]);
  assert.equal(edited.width, template.width);

  assert.throws(() => applyCustomerEdits(template, { logo: { image: PHOTO } }), /cannot be changed/);
  assert.throws(() => applyCustomerEdits(template, { border: { fill: '#ff0000' } }), /cannot be changed/);
  assert.throws(() => applyCustomerEdits(template, { names: { x: 0 } }), /cannot change x/);
  assert.throws(() => applyCustomerEdits(template, { names: { fontFamily: 'Comic Sans' } }), /offered fonts/);
  assert.throws(() => applyCustomerEdits(template, { names: { fill: '#123456' } }), /offered colours/);
  assert.throws(() => applyCustomerEdits(template, { names: { fontSize: 80 } }), /out of range/);
  assert.throws(() => applyCustomerEdits(template, { names: { text: 'x'.repeat(61) } }), /invalid/);
  assert.throws(() => applyCustomerEdits(template, { names: { text: '   ' } }), /Couple names/);
});

// ---------------------------------------------------------------- workflow
test('digital orders skip print stages; physical orders do not', () => {
  assert.equal(canMoveOrder('awaiting_approval', 'ready', 'approved', 'digital'), true);
  assert.equal(canMoveOrder('awaiting_approval', 'ready', 'awaiting_approval', 'digital'), false);
  assert.equal(canMoveOrder('ready_for_print', 'in_print', 'approved', 'digital'), false);
  assert.equal(canMoveOrder('awaiting_approval', 'ready', 'approved', 'physical'), false);
  assert.equal(canMoveOrder('ready_for_print', 'in_print', 'approved'), true);
  assert.ok(!stagesFor('digital').includes('in_print'));
  assert.ok(stagesFor('hybrid').includes('in_print'));
});
