export function configureSharedDatabase(environment, MongoClient, fresh = false) {
  const key = fresh ? 'SK_FRESH_DATABASE_URI' : 'SK_SHARED_DATABASE_URI';
  const expected = fresh ? 'sanjusk_fresh' : 'sanjusk';
  const uri = environment[key];
  if (!uri) throw new Error('Set ' + key + ' for the embedded runtime.');

  let databaseName;
  try {
    databaseName = new MongoClient(uri).options.dbName;
  } catch {
    throw new Error(key + ' is not a valid MongoDB connection string.');
  }
  if (databaseName !== expected) {
    throw new Error(key + ' must explicitly select the ' + expected + ' database.');
  }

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
