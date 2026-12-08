import test from 'node:test';
import assert from 'node:assert/strict';
import { auditCutoverReferences } from '../utils/migration-references.mjs';

class ObjectId {
  _bsontype = 'ObjectId';
  constructor(hex) { this.hex = hex.toLowerCase(); }
  toHexString() { return this.hex; }
}
const id = n => new ObjectId(n.toString(16).padStart(24, '0'));
const key = v => v?.toHexString?.() ?? v;

function fixture(data, calls = [], databaseName = 'sanjusk') {
  return {
    databaseName,
    collection(name) {
      return {
        find(query, options) {
          calls.push({ name, query, options });
          const rows = (data[name] ?? []).filter(row => Object.entries(query).every(([field, value]) =>
            value?.$in ? value.$in.some(v => key(v) === key(row[field])) : value === row[field]));
          // Mirror Mongo inclusion projections, including the centre logo fields.
          const projected = rows.map(row => {
            const result = {};
            for (const [field, include] of Object.entries(options.projection)) {
              if (!include) continue;
              const [head, child] = field.split('.');
              if (child && row[head]?.[child] !== undefined) {
                (result[head] ??= {})[child] = row[head][child];
              } else if (!child && row[head] !== undefined) result[head] = row[head];
            }
            return result;
          });
          return { async *[Symbol.asyncIterator]() { yield* projected; }, toArray: async () => projected };
        },
      };
    },
  };
}

const find = (report, from, field) => report.relations.find(r => r.from === from && r.field === field);
const privateImage = { visibility: 'private', provider: 'cloudinary', deliveryType: 'authenticated',
  resourceType: 'image', source: 'calendar', status: 'active' };

test('accepts guest-owned records, typed references, and correctly scoped Calendar artwork/logo', async () => {
  const artwork = 'a'.repeat(64);
  const logo = 'b'.repeat(64);
  const report = await auditCutoverReferences({ ObjectId, db: fixture({
    calendar_orders: [{ centreId: key(id(40)), type: 'product', productId: key(id(50)) }],
    centers: [{ _id: id(40), details: { logoAssetId: logo } }],
    calendar_products: [{ _id: id(50) }],
    calendar_artwork: [{ scope: 'default', previewAssetId: artwork }],
    assets: [
      { _id: artwork, scope: 'default', role: 'preview', ...privateImage },
      { _id: logo, scope: key(id(40)), role: 'logo-table', ...privateImage },
    ],
    einvite_invitations: [{ _id: id(1), themeId: id(70), userId: null }],
    einvite_themes: [{ _id: id(70), type: 'WEBSITE' }],
    einvite_guests: [{ _id: id(2), invitationId: id(1) }],
    einvite_rsvps: [{ invitationId: id(1), guestId: id(2) }, { invitationId: id(1) }],
  }) });
  assert.equal(report.blocking, 0);
  assert.equal(report.review, 0);
  assert.equal(find(report, 'centers', 'details.logoAssetId').checked, 1);
  assert.equal(find(report, 'einvite_invitations', 'userId').missing, 0);
});

test('separates missing, malformed, dangling and mismatched records from historical review', async () => {
  const artwork = 'f'.repeat(64);
  const privateValue = 'should-never-appear@example.test';
  const report = await auditCutoverReferences({ ObjectId, db: fixture({
    calendar_orders: [{ centreId: key(id(9)), type: 'table' }],
    calendar_artwork: [{ scope: 'default', previewAssetId: artwork }],
    assets: [{ _id: artwork, scope: 'other', role: 'original', ...privateImage }],
    einvite_invitations: [{ _id: id(1), userId: key(id(3)), pdfThemeId: id(4) }],
    einvite_themes: [{ _id: id(4), type: 'WEBSITE' }],
    einvite_users: [{ _id: id(3), email: privateValue }],
    einvite_guests: [{ _id: id(2), invitationId: id(99) }],
    einvite_rsvps: [{ invitationId: id(1), guestId: id(2) }],
    einvite_phone_links: [{}],
  }, [], 'sanjusk_fresh') });
  assert.equal(report.database, 'sanjusk_fresh');
  assert.equal(report.review, 1);
  assert.equal(report.blocking, 6);
  assert.equal(find(report, 'einvite_guests', 'invitationId').dangling, 1);
  assert.equal(find(report, 'einvite_rsvps', 'guestId').mismatched, 1);
  assert.doesNotMatch(JSON.stringify(report), new RegExp(privateValue + '|' + artwork + '|' + key(id(99))));
});

test('batches target lookups, reads only projections, and propagates audit failures', async () => {
  const calls = [];
  const db = fixture({
    einvite_events: Array.from({ length: 205 }, (_, i) => ({ invitationId: id(i + 1) })),
  }, calls);
  assert.equal((await auditCutoverReferences({ db, ObjectId })).blocking, 205);
  const target = calls.filter(call => call.name === 'einvite_invitations' && call.query._id?.$in);
  assert.deepEqual(target.map(call => call.query._id.$in.length), [100, 100, 5]);
  assert.ok(calls.every(call => call.options.projection && call.options.maxTimeMS));
  await assert.rejects(auditCutoverReferences({ ObjectId, db: fixture({}, [], 'wrong') }), /Invalid reference/);
  await assert.rejects(auditCutoverReferences({ ObjectId, db: {
    databaseName: 'sanjusk', collection() { throw new Error('read denied'); },
  } }), /read denied/);
});

test('marks empty modules unverified instead of treating zero problems as parity', async () => {
  const report = await auditCutoverReferences({ db: fixture({}), ObjectId });
  assert.deepEqual(report.coverage, { calendarCentres: 0, invitations: 0 });
  assert.deepEqual(report.unverifiedModules, ['calendar', 'einvite']);
  assert.equal(report.blocking, 0);
});
