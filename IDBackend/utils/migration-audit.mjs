import { destinationCollection, fingerprint, migrationOwners } from './migration-copy.mjs';

const manifestName = '__sk_migration_manifest';
const bsonOptions = { promoteValues: false, promoteLongs: false, batchSize: 5 };
const supported = collection => collection.type === 'collection' &&
  !collection.options?.timeseries && !collection.options?.capped && !collection.options?.encryptedFields;

const identityFields = {
  listings: 'slug',
  users: 'Mobile_number',
  orders: 'gatewayOrderId',
  centers: 'importKey',
  einvite_users: 'email',
  einvite_themes: 'slug',
  einvite_templates: 'slug',
  einvite_video_templates: 'slug',
  einvite_invitations: 'slug',
};

function duplicateCounts(groups) {
  let groupsWithDuplicates = 0;
  let additionalRecords = 0;
  for (const count of groups.values()) {
    if (count < 2) continue;
    groupsWithDuplicates++;
    additionalRecords += count - 1;
  }
  return { groups: groupsWithDuplicates, additionalRecords };
}

function addCandidate(groups, key) {
  groups.set(key, (groups.get(key) ?? 0) + 1);
}

async function scan(collection, EJSON, identityField, includeDuplicates) {
  const documents = new Map();
  const payloads = new Map();
  const identities = new Map();
  if (collection) {
    for await (const document of collection.find({}, bsonOptions)) {
      const { _id, ...payload } = document;
      if (_id === undefined) throw new Error('Missing document ID');
      documents.set(EJSON.stringify(_id, { relaxed: false }), fingerprint(document, EJSON));
      if (!includeDuplicates) continue;
      if (Object.keys(payload).length) addCandidate(payloads, fingerprint(payload, EJSON));
      const value = identityField ? payload[identityField] : undefined;
      if (value != null && (typeof value !== 'string' || value.trim())) {
        const normalized = identityField === 'email' && typeof value === 'string'
          ? value.toLowerCase().trim()
          : value;
        addCandidate(identities, fingerprint({ value: normalized }, EJSON));
      }
    }
  }
  return {
    documents,
    duplicates: includeDuplicates ? {
      identicalPayload: duplicateCounts(payloads),
      ...(identityField && { businessKey: { field: identityField, ...duplicateCounts(identities) } }),
    } : undefined,
  };
}

function indexFingerprint(index, EJSON) {
  const { key, v, ns, background, ...options } = index;
  // Compound index key order determines which queries the index supports.
  return fingerprint({ keys: Object.entries(key), options }, EJSON);
}

export async function auditCollection(source, target, EJSON, duplicateAudit) {
  const { documents: before, duplicates: targetDuplicates } =
    await scan(target, EJSON, duplicateAudit?.identityField, Boolean(duplicateAudit));
  const { documents: current, duplicates: sourceDuplicates } =
    await scan(source, EJSON, duplicateAudit?.identityField, Boolean(duplicateAudit));
  let sourceOnly = 0;
  let changed = 0;
  let targetOnly = 0;
  for (const [id, checksum] of current) {
    if (!before.has(id)) sourceOnly++;
    else if (before.get(id) !== checksum) changed++;
  }
  for (const id of before.keys()) {
    if (!current.has(id)) targetOnly++;
  }

  const [sourceIndexes, targetIndexes] = await Promise.all([
    source?.indexes() ?? [],
    target?.indexes() ?? [],
  ]);
  const signatures = new Map(targetIndexes.map(index => [index.name, indexFingerprint(index, EJSON)]));
  const indexDifferences = [];
  for (const index of sourceIndexes) {
    if (signatures.get(index.name) !== indexFingerprint(index, EJSON)) indexDifferences.push(index.name);
    signatures.delete(index.name);
  }
  indexDifferences.push(...signatures.keys());

  return {
    sourceCount: current.size, targetCount: before.size, sourceOnly, changed, targetOnly, indexDifferences,
    ...(duplicateAudit && { duplicateCandidates: { source: sourceDuplicates, target: targetDuplicates } }),
  };
}

export async function auditMigration({ source, target, owner, EJSON, includeDuplicates = false }) {
  if (target.databaseName !== 'sanjusk' || !migrationOwners.includes(owner)) {
    throw new Error('Invalid migration audit destination');
  }

  if (source.databaseName === target.databaseName) throw new Error('Source and target database names match');
  const manifest = target.collection(manifestName);
  const [snapshot, claims, sources, destinations] = await Promise.all([
    manifest.findOne({ _id: 'snapshot:' + owner }),
    manifest.find({ owner }).toArray(),
    source.listCollections({}, { nameOnly: false }).toArray(),
    target.listCollections({}, { nameOnly: false }).toArray(),
  ]);
  const destinationByName = new Map(destinations.map(collection => [collection.name, collection]));
  const prefix = destinationCollection(owner, '');
  const owned = new Set(claims.filter(item => typeof item._id === 'string' && !item._id.startsWith('snapshot:')).map(item => item._id));
  // Historical manifests also record the collection names in the snapshot summary.
  const recorded = new Set((snapshot?.summary ?? []).map(row => row.collection).filter(name => typeof name === 'string'));
  const sourceByDestination = new Map(sources
    .filter(collection => !collection.name.startsWith('system.') && collection.name !== manifestName)
    .map(collection => [destinationCollection(owner, collection.name), collection]));
  const names = new Set([...sourceByDestination.keys(), ...owned]);
  for (const name of recorded) {
    const mapped = prefix && !name.startsWith(prefix) ? prefix + name : name;
    names.add(mapped);
  }
  const rows = [];
  for (const name of [...names].sort()) {
    if (name === manifestName || name.startsWith('system.') || (prefix && !name.startsWith(prefix))) continue;
    const src = sourceByDestination.get(name);
    const dest = destinationByName.get(name);
    const claim = dest ? await manifest.findOne({ _id: name }) : null;
    if (dest && (claim ? claim.owner !== owner : !recorded.has(name) && !recorded.has(src?.name ?? name.slice(prefix.length)))) {
      rows.push({ collection: name, issue: 'unconfirmed ownership' });
      continue;
    }
    if ((src && !supported(src)) || (dest && !supported(dest))) {
      rows.push({ collection: name, issue: 'unsupported collection type' });
      continue;
    }
    if (!src && !dest) {
      rows.push({ collection: name, issue: 'missing on both sides' });
      continue;
    }
    const results = await auditCollection(
      src && source.collection(src.name), dest && target.collection(name), EJSON,
      includeDuplicates ? { identityField: Object.hasOwn(identityFields, name) ? identityFields[name] : undefined } : undefined,
    );
    rows.push({
      collection: name,
      ...results,
      collectionOptionsDiffer: Boolean(src && dest) && fingerprint(src.options ?? {}, EJSON) !== fingerprint(dest.options ?? {}, EJSON),
    });
  }
  return {
    owner,
    snapshotVerified: snapshot?.state === 'snapshot_verified',
    verifiedAt: snapshot?.verifiedAt ?? null,
    snapshotCollections: recorded.size,
    collections: rows,
    matches: snapshot?.state === 'snapshot_verified' && rows.length > 0 && rows.every(row =>
      !row.issue && !row.sourceOnly && !row.changed && !row.targetOnly && !row.indexDifferences.length && !row.collectionOptionsDiffer),
  };
}
