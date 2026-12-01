export function configureSharedDatabase(environment, MongoClient) {
  const uri = environment.SK_SHARED_DATABASE_URI;
  if (!uri) throw new Error('Set SK_SHARED_DATABASE_URI for the embedded runtime.');

  let databaseName;
  try {
    databaseName = new MongoClient(uri).options.dbName;
  } catch {
    throw new Error('SK_SHARED_DATABASE_URI is not a valid MongoDB connection string.');
  }
  if (databaseName !== 'sanjusk') {
    throw new Error('SK_SHARED_DATABASE_URI must explicitly select the sanjusk database.');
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
