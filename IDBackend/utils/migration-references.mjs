// Read-only cutover checks. A matching copy can still contain broken relations.
// The report contains counts, never document IDs, media URLs or identity data.
const documentId = /^[a-f0-9]{24}$/i;
const assetId = /^[a-f0-9]{64}$/;
const options = { maxTimeMS: 15000, batchSize: 100 };
const batchSize = 100;

const checks = [
  { from: 'calendar_orders', field: 'centreId', to: 'centers', encoding: 'string', history: true },
  { from: 'calendar_orders', field: 'productId', to: 'calendar_products', encoding: 'string',
    filter: { type: 'product' }, history: true },
  ...['original', 'preview'].map(role => ({
    from: 'calendar_artwork', field: role + 'AssetId', to: 'assets', encoding: 'asset',
    optional: true, role, scopeField: 'scope',
  })),
  { from: 'calendar_products', field: 'imageAssetId', to: 'assets', encoding: 'asset',
    optional: true, role: 'product', fixedScope: 'calendar-products' },
  ...[['details', 'logo-table'], ['wallDetails', 'logo-wall']].map(([field, role]) => ({
    from: 'centers', field: field + '.logoAssetId', to: 'assets', encoding: 'asset',
    optional: true, role, scopeField: '_id',
  })),
  { from: 'einvite_invitations', field: 'userId', to: 'einvite_users', optional: true },
  { from: 'einvite_invitations', field: 'themeId', to: 'einvite_themes', optional: true, themeType: 'WEBSITE' },
  { from: 'einvite_invitations', field: 'pdfThemeId', to: 'einvite_themes', optional: true, themeType: 'PDF' },
  { from: 'einvite_invitations', field: 'templateId', to: 'einvite_templates', optional: true },
  { from: 'einvite_templates', field: 'themeId', to: 'einvite_themes' },
  ...['phone_links', 'events', 'guests', 'rsvps', 'media', 'deployments'].map(name => ({
    from: 'einvite_' + name, field: 'invitationId', to: 'einvite_invitations',
  })),
  { from: 'einvite_rsvps', field: 'guestId', to: 'einvite_guests', optional: true, sameInvitation: true },
];

function idText(value) {
  return value?._bsontype === 'ObjectId' && typeof value.toHexString === 'function'
    ? value.toHexString()
    : null;
}

function resolveReference(value, check, ObjectId) {
  if (check.encoding === 'asset') return typeof value === 'string' && assetId.test(value) ? value : null;
  if (check.encoding === 'string') {
    return typeof value === 'string' && documentId.test(value) ? new ObjectId(value) : null;
  }
  return documentId.test(idText(value) ?? '') ? value : null;
}

const keyOf = value => idText(value) ?? value;
const at = (row, field) => field.split('.').reduce((value, part) => value?.[part], row);

async function inspect(db, check, ObjectId) {
  const { from, field, to, role, scopeField, fixedScope, themeType, sameInvitation } = check;
  const results = {
    from, field, to, severity: check.history ? 'review' : 'blocking',
    scanned: 0, checked: 0, missing: 0, invalid: 0, dangling: 0, mismatched: 0,
  };
  const sourceProjection = { _id: 0, [field]: 1 };
  const targetProjection = { _id: 1 };
  if (role) {
    if (scopeField) sourceProjection[scopeField] = 1;
    Object.assign(targetProjection, { scope: 1, role: 1, visibility: 1, source: 1, status: 1,
      provider: 1, deliveryType: 1, resourceType: 1 });
  }
  if (themeType) targetProjection.type = 1;
  if (sameInvitation) sourceProjection.invitationId = targetProjection.invitationId = 1;

  let batch = [];
  async function flush() {
    if (!batch.length) return;
    const ids = new Map(batch.map(({ id }) => [keyOf(id), id]));
    const resolved = await db.collection(to).find(
      { _id: { $in: [...ids.values()] } }, { ...options, projection: targetProjection },
    ).toArray();
    const byId = new Map(resolved.map(row => [keyOf(row._id), row]));
    for (const { id, row } of batch) {
      const scope = fixedScope ?? (scopeField === '_id' ? idText(row._id) : row[scopeField]);
      const target = byId.get(keyOf(id));
      if (!target) results.dangling++;
      else if (
        (role && (typeof scope !== 'string' || target.scope !== scope ||
          target.role !== role || target.visibility !== 'private' ||
          target.source !== 'calendar' || target.status !== 'active' || target.provider !== 'cloudinary' ||
          target.deliveryType !== 'authenticated' || target.resourceType !== 'image')) ||
        (themeType && target.type !== themeType) ||
        (sameInvitation && (!idText(row.invitationId) || idText(row.invitationId) !== idText(target.invitationId)))
      ) results.mismatched++;
    }
    batch = [];
  }

  for await (const row of db.collection(from).find(check.filter ?? {}, { ...options, projection: sourceProjection })) {
    results.scanned++;
    const value = at(row, field);
    if (value == null || (role && value === '')) {
      if (!check.optional) results.missing++;
      continue;
    }
    const id = resolveReference(value, check, ObjectId);
    if (id === null) {
      results.invalid++;
      continue;
    }
    results.checked++;
    batch.push({ id, row });
    if (batch.length >= batchSize) await flush();
  }
  await flush();
  return results;
}

export async function auditCutoverReferences({ db, ObjectId }) {
  if (!['sanjusk', 'sanjusk_fresh'].includes(db.databaseName)) {
    throw new Error('Invalid reference audit destination');
  }
  const relations = [];
  for (const check of checks) relations.push(await inspect(db, check, ObjectId));
  const problems = row => row.missing + row.invalid + row.dangling + row.mismatched;
  const blocking = relations.filter(row => row.severity === 'blocking').reduce((n, row) => n + problems(row), 0);
  const review = relations.filter(row => row.severity === 'review').reduce((n, row) => n + problems(row), 0);
  const coverage = {
    calendarCentres: relations.find(row => row.from === 'centers').scanned,
    invitations: relations.find(row => row.from === 'einvite_invitations').scanned,
  };
  const unverifiedModules = [
    ...(coverage.calendarCentres ? [] : ['calendar']),
    ...(coverage.invitations ? [] : ['einvite']),
  ];
  return { database: db.databaseName, coverage, unverifiedModules, blocking, review, relations };
}
