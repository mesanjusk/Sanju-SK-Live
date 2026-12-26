// Counts repeated and broken website records. Reads only, and prints no customer names or numbers.
//
//   SK_PROVISIONING_MONGODB_URI=... SK_DATABASE_NAME=... SK_COLLECTION_PREFIX=web_ npm run check:data
//
// The same check, with products from MIS included, is under Shop tools → Shop settings → Data check.
import mongoose from 'mongoose';
import { configureSharedDatabase } from '../../unified/shared-database.mjs';
import { checkData } from '../platform/dataCheck.js';
import { prefixedDb } from '../utils/collectionPrefix.mjs';

const { MongoClient } = mongoose.mongo;
let client;
try {
  const { uri, databaseName } = configureSharedDatabase({ MONGODB_URI: process.env.SK_PROVISIONING_MONGODB_URI, SK_DATABASE_NAME: process.env.SK_DATABASE_NAME, SK_COLLECTION_PREFIX: process.env.SK_COLLECTION_PREFIX }, MongoClient, true);
  client = await new MongoClient(uri, { serverSelectionTimeoutMS: 10000 }).connect();
  const { checks } = await checkData(prefixedDb(client.db(databaseName), process.env));
  for (const c of checks.filter((x) => !x.key.startsWith('card_') && !x.key.startsWith('product_'))) {
    console.log(`${String(c.count).padStart(6)}  ${c.label}${c.count ? `. ${c.advice}` : ''}`);
    if (c.examples.length) console.log('        ' + c.examples.join(', '));
  }
} catch (error) {
  // Driver messages can contain connection details.
  console.error('Data check failed.', error.name, typeof error.code === 'number' ? error.code : '', String(error.name).startsWith('Mongo') ? '' : error.message);
  process.exitCode = 1;
} finally { await client?.close(); }
