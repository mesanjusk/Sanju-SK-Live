import mongoose from 'mongoose';
import {runCopy} from './utils/migration-copy.mjs';
import cloudinary from './utils/cloudinary.js';
import {runCalendarAssetCopy} from './utils/calendarAssetCopy.mjs';
import dotenv from 'dotenv';
import { auditMigration } from './utils/migration-audit.mjs';
import { createStoreApp } from './app.js';

import Listing from './models/Listing.js';
import {backfillListingSlugs} from './utils/productSeo.js';
import { assertSafeDatabase, installCollectionPrefix, collectionPrefix } from './utils/collectionPrefix.mjs';

dotenv.config();

const app = createStoreApp();
const PORT = process.env.PORT || 5000;
const MONGO_URI = process.env.MONGO_URI;

if (!MONGO_URI) {
  console.error('❌ MONGO_URI not set in environment.');
  process.exit(1);
}

async function runWebsiteAudit() {
  if (process.env.SK_MIGRATION_AUDIT !== '1') return;
  if (!process.env.SK_MIGRATION_TARGET_URI) {
    console.error('SK_MIGRATION_AUDIT_BLOCKED target not configured');
    return;
  }
  const { MongoClient, BSON } = mongoose.mongo;
  let connection;
  try {
    connection = new MongoClient(process.env.SK_MIGRATION_TARGET_URI, {
      maxPoolSize: 2, serverSelectionTimeoutMS: 10000,
    });
    await connection.connect();
    const report = await auditMigration({
      source: mongoose.connection.db,
      target: connection.db('sanjusk'),
      owner: 'website',
      EJSON: BSON.EJSON,
    });
    console.log('SK_MIGRATION_AUDIT ' + JSON.stringify(report));
  } catch {
    console.error('SK_MIGRATION_AUDIT_BLOCKED database comparison failed');
  } finally {
    await connection?.close().catch(() => {});
  }
}

// Catch any unhandled promise rejections so they don't silently crash the process
process.on('unhandledRejection', (reason) => {
  console.error('❌ Unhandled rejection:', reason);
});

mongoose
  .connect(MONGO_URI, { useNewUrlParser: true, useUnifiedTopology: true })
  .then(async () => {
    // Never write website data into a non-website database (MIS) unless the
    // web_ collection prefix is switched on.
    assertSafeDatabase(mongoose.connection.db.databaseName);
    installCollectionPrefix(mongoose.connection);
    console.log('✅ Connected to MongoDB');
    try {
      const count=await backfillListingSlugs(Listing);
      if(count)console.log('SEO migrated product slugs:',count);
    }catch(error){console.error('SEO slug backfill failed; ID links remain available',error);}

    console.log('✅ Routes registered: leads, inbox, confi/effective-wa-number, webhook');
    app.listen(PORT, '0.0.0.0', () => {
      console.log(`🚀 Server running on 0.0.0.0:${PORT}`);
      // Old cutover tools address raw collection names: never in shared mode.
      if (collectionPrefix()) return;
      void runCopy({source:mongoose.connection.db,clientClass:mongoose.mongo.MongoClient,EJSON:mongoose.mongo.BSON.EJSON,owner:'website'}).catch(()=>console.error('SK_MIGRATION_BLOCKED website initialization'));
      void runWebsiteAudit();
      void runCalendarAssetCopy({clientClass:mongoose.mongo.MongoClient,cloud:cloudinary}).catch(()=>console.error('SK_CLOUDINARY_BLOCKED initialization'));
    });
  })
  .catch((err) => {
    console.error('❌ MongoDB connection error:', err);
    process.exit(1);
  });
