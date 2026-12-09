import mongoose from 'mongoose';
import { backfillProductUuids, prepareProductUuidIndex } from '../utils/productUuid.js';

const args = process.argv.slice(2);
const dbName = args.find(arg => arg.startsWith('--database='))?.slice(11);
const limit = args.find(arg => arg.startsWith('--limit='))?.slice(8);
if (!dbName || !/^[a-zA-Z0-9_-]{1,63}$/.test(dbName) || !process.env.SK_PRODUCT_UUID_MONGO_URI ||
    (args.includes('--apply') && args.includes('--prepare-index')) ||
    args.some(arg => arg !== '--apply' && arg !== '--prepare-index' && arg !== '--database=' + dbName && arg !== '--limit=' + limit)) {
  console.error('Usage: SK_PRODUCT_UUID_MONGO_URI=<protected URI> node scripts/backfillProductUuids.js --database=<verified db> [--limit=200] [--prepare-index | --apply]');
  process.exit(2);
}
// Do not inherit application runtime DB settings or create any indexes in dry-run.
const client = new mongoose.mongo.MongoClient(process.env.SK_PRODUCT_UUID_MONGO_URI, { serverSelectionTimeoutMS: 5000 });
try {
  await client.connect();
  const configured = client.db().databaseName;
  if (configured !== dbName) throw Object.assign(new Error('URI must name the exact requested database.'), { code: 'DATABASE_MISMATCH' });
  const db = client.db(dbName);
  if (!await db.listCollections({ name: 'listings' }, { nameOnly: true }).hasNext()) {
    throw Object.assign(new Error('Expected listings collection is missing.'), { code: 'LISTINGS_MISSING' });
  }
  const apply = args.includes('--apply');
  const collection = db.collection('listings');
  const report = await backfillProductUuids(collection, { apply, ...(limit !== undefined ? { limit: Number(limit) } : {}) });
  const prepare = args.includes('--prepare-index');
  if (prepare) {
    if (report.invalid || report.duplicateGroups) throw Object.assign(new Error('UUID audit is not clean.'), { code: 'UUID_AUDIT_NOT_CLEAN' });
    await prepareProductUuidIndex(collection);
  }
  console.log(JSON.stringify({ mode: prepare ? 'prepare-index' : apply ? 'apply' : 'dry-run', database: dbName, ...report }));
} catch (error) {
  // Do not print credentials, listing information or database connection errors.
  console.error('Product UUID backfill stopped:', error.code ?? 'BACKFILL_FAILED');
  process.exitCode = 1;
} finally {
  await client.close();
}
