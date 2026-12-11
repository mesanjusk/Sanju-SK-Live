// One database for MIS Both and sanjusk.in (dependency-free core).
//
// When SK_COLLECTION_PREFIX=web_ the website stores every one of its own
// collections under a web_ name (web_users, web_listings, web_commerceorders,
// web_einvite_themes ...) so it can live inside the MIS database without
// touching MIS collections such as users, customers, orders or accounts.
// Unset (the default) changes nothing: names stay exactly as they are today.

export const ALLOWED_PREFIXES = Object.freeze(['', 'web_']);
export const WEBSITE_DATABASES = Object.freeze(['sanjusk', 'sanjusk_fresh']);

export function collectionPrefix(env = process.env) {
  const prefix = String(env.SK_COLLECTION_PREFIX ?? '').trim();
  if (!ALLOWED_PREFIXES.includes(prefix)) throw Error('SK_COLLECTION_PREFIX must be empty or web_');
  return prefix;
}

// Physical name for a website collection. Idempotent: web_x stays web_x.
export function webCollection(name, env = process.env) {
  const prefix = collectionPrefix(env);
  const value = String(name);
  if (!prefix || value.startsWith(prefix) || value.startsWith('system.')) return value;
  return prefix + value;
}

const BLOCKED = new Set(['dropDatabase', 'dropCollection', 'renameCollection']);

// Wraps a native driver Db so collection(name) and createCollection(name) are
// prefixed, and database-wide destructive calls are refused, while the
// website shares the MIS database.
export function prefixedDb(db, env = process.env) {
  if (!collectionPrefix(env) || !db || db.__skPrefixed) return db;
  return new Proxy(db, {
    get(target, prop, receiver) {
      if (prop === '__skPrefixed') return true;
      if (prop === 'collection') return (name, options) => target.collection(webCollection(name, env), options);
      if (prop === 'createCollection') return (name, options) => target.createCollection(webCollection(name, env), options);
      if (BLOCKED.has(prop)) return () => { throw Error(`${String(prop)} is blocked while sharing the MIS database`); };
      const value = Reflect.get(target, prop, receiver);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
}

// Makes mongoose.connection.db (and every reconnection) a prefixed Db.
// Model collections already carry explicit web_ names, so the idempotent
// prefix leaves them unchanged.
export function installCollectionPrefix(connection, env = process.env) {
  if (!collectionPrefix(env)) return connection;
  const wrap = () => { if (connection.db) connection.db = prefixedDb(connection.db, env); };
  wrap();
  connection.on?.('connected', wrap);
  connection.on?.('reconnected', wrap);
  return connection;
}

// Refuses to run against a non-website database (such as MIS) unless the
// web_ prefix is switched on, so website data can never land in MIS
// collections like users, customers or orders.
export function assertSafeDatabase(databaseName, env = process.env) {
  if (WEBSITE_DATABASES.includes(databaseName)) return;
  if (collectionPrefix(env) !== 'web_') {
    throw Error(`Database ${databaseName} is not a website database. Set SK_COLLECTION_PREFIX=web_ to share it.`);
  }
}

// Old cutover and migration tools address collections by raw name. They must
// not run while the website shares the MIS database.
export function refuseInSharedMode(tool, env = process.env) {
  if (collectionPrefix(env)) throw Error(`${tool} cannot run while SK_COLLECTION_PREFIX is set.`);
}
