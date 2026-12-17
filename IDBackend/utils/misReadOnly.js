// Read-only access to the live MIS Both database.
//
// MIS is the authoritative ERP. The website opens a SECOND connection to it,
// separate from the website's own database, and may only READ the master
// collections listed below. This module never hands out the connection, the db handle or a
// collection object: callers get find/findOne helpers and nothing else, so no
// code path here can insert, update, delete, drop or build an index in MIS.
// No Mongoose models are registered on this connection, so autoIndex and
// syncIndexes cannot touch MIS either.
//
// Switched off unless MIS_CATALOGUE_ENABLED=1 and MIS_DATABASE_URI is set
// (Render environment variable only, never in code).

const WEBSITE_DATABASES = ['sanjusk', 'sanjusk_fresh'];

// item_web_profiles: photos, description and show/hide that MIS saves for
// its items from the "Website Items" screen.
// item_designs: designs of a product (photos, template names) from the MIS
// "Website Designs" screen. Print files are never read.
// item_options: add-on options (printing sides, lamination, frame…). Only
// selling fields are read; staff-only production details never are.
// item_price_tables: an item's "Options & prices" (size, GSM, paper… and the
// selling rate of each mix). Our cost per row is never read.
export const MIS_READ_COLLECTIONS = Object.freeze(['itemgroups', 'items', 'ratecards', 'item_web_profiles', 'item_designs', 'item_options', 'item_price_tables']);
const MAX_ROWS = 20000;
const QUERY_MS = 15000;

export function misCatalogueEnabled(env = process.env) {
  return env.MIS_CATALOGUE_ENABLED === '1' && Boolean(env.MIS_DATABASE_URI);
}

function assertAllowed(name) {
  if (!MIS_READ_COLLECTIONS.includes(name)) throw Error(`MIS collection not readable from the website: ${name}`);
}

function assertSafeFilter(filter) {
  // Filters are written in this codebase only; still refuse server-side JS.
  if (JSON.stringify(filter || {}).includes('"$where"')) throw Error('Refused $where in MIS query');
}

// Wraps a native driver Db in a read-only facade.
export function readOnlyMis(db) {
  return Object.freeze({
    async find(name, filter = {}, projection = undefined) {
      assertAllowed(name); assertSafeFilter(filter);
      return db.collection(name).find(filter, { projection, maxTimeMS: QUERY_MS }).limit(MAX_ROWS).toArray();
    },
    async findOne(name, filter = {}, projection = undefined) {
      assertAllowed(name); assertSafeFilter(filter);
      return db.collection(name).findOne(filter, { projection, maxTimeMS: QUERY_MS });
    },
  });
}

let pending = null;

// Opens (once) the separate MIS connection and returns the read-only facade.
export async function connectMisReadOnly({ env = process.env, mongoose } = {}) {
  if (!misCatalogueEnabled(env)) throw Error('MIS catalogue is switched off');
  if (!pending) {
    pending = (async () => {
      const conn = mongoose.createConnection(env.MIS_DATABASE_URI, {
        autoIndex: false, autoCreate: false, readPreference: 'secondaryPreferred',
        maxPoolSize: 5, serverSelectionTimeoutMS: 10000,
      });
      await conn.asPromise();
      const name = conn.db.databaseName;
      if (WEBSITE_DATABASES.includes(name) || name === 'test') {
        await conn.close();
        throw Error('MIS_DATABASE_URI must explicitly name the MIS database');
      }
      return readOnlyMis(conn.db);
    })().catch((error) => { pending = null; throw error; });
  }
  return pending;
}
