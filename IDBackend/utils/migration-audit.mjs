import { fingerprint } from './migration-copy.mjs';

const manifestName = '__sk_migration_manifest';
const bsonOptions = { promoteValues: false, promoteLongs: false, batchSize: 5 };
const supported = collection => collection.type === 'collection' &&
  !collection.options?.timeseries && !collection.options?.capped && !collection.options?.encryptedFields;

async function scan(collection, EJSON) {
  const documents = new Map();
  for await (const document of collection.find({}, bsonOptions)) {
    if (document._id === undefined) throw new Error('Missing document ID');
    documents.set(EJSON.stringify(document._id, { relaxed: false }), fingerprint(document, EJSON));
  }
  return documents;
}

function indexFingerprint(index, EJSON) {
  const { key, v, ns, background, ...options } = index;
  // Compound index key order determines which queries the index supports.
  return fingerprint({ keys: Object.entries(key), options }, EJSON);
}

export async function auditCollection(source, target, EJSON) {
  const before = target ? await scan(target, EJSON) : new Map();
  const current = source ? await scan(source, EJSON) : new Map();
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

  return { sourceCount: current.size, targetCount: before.size, sourceOnly, changed, targetOnly, indexDifferences };
}

export async function auditMigration({ source, target, owner, EJSON }) {
  if (target.databaseName !== 'sanjusk' || !['website', 'calendar', 'einvite'].includes(owner)) {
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
  const prefix = owner === 'einvite' ? 'einvite_' : '';
  const owned = new Set(claims.filter(item => typeof item._id === 'string' && !item._id.startsWith('snapshot:')).map(item => item._id));
  // Historical manifests also record the collection names in the snapshot summary.
  const recorded = new Set((snapshot?.summary ?? []).map(row => row.collection).filter(name => typeof name === 'string'));
  const sourceByDestination = new Map(sources
    .filter(collection => !collection.name.startsWith('system.') && collection.name !== manifestName)
    .map(collection => [prefix + collection.name, collection]));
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
    const results = await auditCollection(src && source.collection(src.name), dest && target.collection(name), EJSON);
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
