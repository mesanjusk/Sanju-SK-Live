// Older leads into the new pipeline. Shows what it would do unless told to apply.
//
//   SK_PROVISIONING_MONGODB_URI=... SK_DATABASE_NAME=... SK_COLLECTION_PREFIX=web_ npm run migrate:leads
//   …                                                                   npm run migrate:leads -- --apply
//   …                                                                   npm run migrate:leads -- --rollback=<batch>
import mongoose from 'mongoose';
import { configureSharedDatabase } from '../../unified/shared-database.mjs';
import { prefixedDb } from '../utils/collectionPrefix.mjs';
import { applyLeadMigration, planLeadMigration, rollbackLeadMigration } from '../platform/storefront/migrateLeads.js';

const { MongoClient } = mongoose.mongo;
let client;
try {
  const { uri, databaseName } = configureSharedDatabase({ MONGODB_URI: process.env.SK_PROVISIONING_MONGODB_URI, SK_DATABASE_NAME: process.env.SK_DATABASE_NAME, SK_COLLECTION_PREFIX: process.env.SK_COLLECTION_PREFIX }, MongoClient, true);
  client = await new MongoClient(uri, { serverSelectionTimeoutMS: 10000 }).connect();
  const db = prefixedDb(client.db(databaseName), process.env), batch = process.argv.find((a) => a.startsWith('--rollback='))?.slice(11);
  if (batch) console.log('Taken back:', JSON.stringify(await rollbackLeadMigration(db, batch)));
  else if (process.argv.includes('--apply')) { const r = await applyLeadMigration(db); console.log('Done:', JSON.stringify(r), `\nTo undo: npm run migrate:leads -- --rollback=${r.batch}`); } else {
    const p = await planLeadMigration(db), n = (k) => p.changes.filter((c) => c.set[k]).length;
    console.log(`Dry run, nothing written. ${p.total} leads, ${p.changes.length} to update: ${n('stage')} get a stage, ${n('openKey')} become the open lead for their number. ${p.withoutMobile} have no usable mobile number and stay as they are.\nRun again with --apply to write.`);
  }
} catch (error) {
  // Driver messages can contain connection details.
  console.error('Lead migration failed.', error.name, typeof error.code === 'number' ? error.code : '', String(error.name).startsWith('Mongo') ? '' : error.message);
  process.exitCode = 1;
} finally { await client?.close(); }
