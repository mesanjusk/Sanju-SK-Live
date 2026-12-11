import { assertSafeDatabase } from '../IDBackend/utils/collectionPrefix.mjs';

const DATABASE_NAME = /^[A-Za-z0-9_-]{1,63}$/;

/**
 * Return `uri` with its database path set to `name`, keeping credentials,
 * hosts and options unchanged. Works for mongodb:// (including multi-host)
 * and mongodb+srv:// strings. Credentials must already be URL-encoded, as
 * the driver requires, so "/" cannot appear inside them.
 */
export function withDatabaseName(uri, name) {
  if (!DATABASE_NAME.test(name)) throw new Error('SK_DATABASE_NAME is not a valid database name.');
  const scheme = uri.indexOf('://');
  if (scheme < 0) throw new Error('Not a MongoDB connection string.');
  const at = uri.indexOf('@', scheme + 3);
  const queryAt = uri.indexOf('?', scheme + 3);
  const authorityStart = at >= 0 && (queryAt < 0 || at < queryAt) ? at + 1 : scheme + 3;
  const slash = uri.indexOf('/', authorityStart);
  const end = queryAt >= 0 ? queryAt : uri.length;
  const authorityEnd = slash >= 0 && slash < end ? slash : end;
  return uri.slice(0, authorityEnd) + '/' + name + uri.slice(end);
}

export function configureSharedDatabase(environment, MongoClient, fresh = false) {
  const key = fresh ? 'MONGODB_URI' : 'SK_SHARED_DATABASE_URI';
  // SK_DATABASE_NAME explicitly selects the database (for example `sanjusk`).
  // The connection string's database path is replaced with it, so every
  // mounted module (Mongoose, the Calendar driver and Prisma) uses the same one.
  // Without it the URI itself must name the expected default database.
  const configured = environment.SK_DATABASE_NAME?.trim();
  if (configured && !DATABASE_NAME.test(configured)) {
    throw new Error('SK_DATABASE_NAME is not a valid database name.');
  }
  const expected = configured || (fresh ? 'sanjusk_fresh' : 'sanjusk');
  const original = environment[key];
  if (!original) throw new Error('Set ' + key + ' for the embedded runtime.');

  let uri, databaseName;
  try {
    uri = configured ? withDatabaseName(original, configured) : original;
    databaseName = new MongoClient(uri).options.dbName;
  } catch {
    throw new Error(key + ' is not a valid MongoDB connection string.');
  }
  if (databaseName !== expected) {
    throw new Error(key + ' must explicitly select the ' + expected + ' database.');
  }
  // Sharing a non-website database (the MIS database) needs SK_COLLECTION_PREFIX=web_.
  assertSafeDatabase(databaseName, environment);

  // The mounted modules keep their existing MongoDB APIs and collection mappings.
  // They receive the same connection at runtime without changing standalone deployments.
  Object.assign(environment, {
    MONGO_URI: uri,
    MONGODB_URI: uri,
    MONGODB_DB: databaseName,
    DATABASE_URL: uri,
    SK_SNAPSHOT_URI: uri,
  });
  return { uri, databaseName };
}
