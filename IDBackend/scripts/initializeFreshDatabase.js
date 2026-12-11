// Controlled, repeat-safe database initialisation. Run with a provisioning
// account that may create collections and indexes:
//
//   SK_PROVISIONING_MONGODB_URI=mongodb+srv://... \
//   SK_DATABASE_NAME=sanjusk \
//   [SK_ADMIN_NAME=... SK_ADMIN_MOBILE=9xxxxxxxxx SK_ADMIN_PASSWORD=<16+ chars>] \
//   npm run db:initialize
//
// See platform/initialize.js for exactly what it does. It never deletes data.

import mongoose from 'mongoose';
import { configureSharedDatabase } from '../../unified/shared-database.mjs';
import { initializeDatabase } from '../platform/initialize.js';

async function main() {
  const { uri, databaseName } = configureSharedDatabase(
    { MONGODB_URI: process.env.SK_PROVISIONING_MONGODB_URI, SK_DATABASE_NAME: process.env.SK_DATABASE_NAME },
    mongoose.mongo.MongoClient, true,
  );
  // Loading the app registers the same Mongoose models used in production.
  await import('../app.js');
  const { default: User, hashUserPassword } = await import('../models/User.js');
  await mongoose.connect(uri, { dbName: databaseName, autoIndex: false, autoCreate: false, serverSelectionTimeoutMS: 10000 });
  const summary = await initializeDatabase({
    db: mongoose.connection.db,
    models: Object.values(mongoose.models),
    User,
    hashUserPassword,
    expectedName: databaseName,
  });
  console.log('Database initialised:', JSON.stringify(summary));
}

try {
  await main();
} catch (error) {
  // Driver errors can contain connection and account details.
  console.error('Database initialization failed. Check the provisioning URI, index permissions and first-admin settings.',
    error.name, typeof error.code === 'number' ? error.code : '', error instanceof Error && !error.name.startsWith('Mongo') ? error.message : '');
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
