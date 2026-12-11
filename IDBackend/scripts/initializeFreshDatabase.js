// Controlled, repeat-safe database initialisation. Run manually with a
// provisioning account that may create collections and indexes; the running
// app uses a least-privileged account and never creates indexes itself.
//
//   SK_PROVISIONING_MONGODB_URI=mongodb+srv://.../sanjusk_fresh \
//   [SK_DATABASE_NAME=sanjusk_fresh] \
//   [SK_ADMIN_NAME=... SK_ADMIN_MOBILE=9xxxxxxxxx SK_ADMIN_PASSWORD=<16+ chars>] \
//   npm run db:initialize
//
// It creates missing collections and indexes, records the role catalogue and
// optionally the first administrator. It never drops, renames or deletes
// anything, and creates no products, orders or sample media.

import mongoose from 'mongoose';
import { configureSharedDatabase } from '../../unified/shared-database.mjs';
import { ensurePlatformDatabase, expectedDatabaseName } from '../platform/collections.js';
import { ROLES } from '../platform/permissions.js';

async function initialize() {
  const { uri, databaseName } = configureSharedDatabase(
    { MONGODB_URI: process.env.SK_PROVISIONING_MONGODB_URI, SK_DATABASE_NAME: process.env.SK_DATABASE_NAME },
    mongoose.mongo.MongoClient, true,
  );
  const { SK_ADMIN_NAME: name, SK_ADMIN_PASSWORD: password, SK_ADMIN_MOBILE: mobile } = process.env;
  const bootstrapAdmin = Boolean(name || password || mobile);
  if (bootstrapAdmin && (!name?.trim() || !password || password.length < 16 || !/^[6-9][0-9]{9}$/.test(mobile ?? ''))) {
    throw new Error('Invalid administrator configuration');
  }

  // Loading the app registers the same Mongoose models used in production.
  await import('../app.js');
  const { default: User, hashUserPassword } = await import('../models/User.js');
  await mongoose.connect(uri, { dbName: databaseName, autoIndex: false, autoCreate: false, serverSelectionTimeoutMS: 10000 });
  const db = mongoose.connection.db;

  for (const model of Object.values(mongoose.models)) await model.createIndexes();
  const report = await ensurePlatformDatabase(db, { expectedName: expectedDatabaseName({ SK_DATABASE_NAME: databaseName }) });
  // Calendar centres keep their own import key.
  await db.collection('centers').createIndex({ importKey: 1 }, { unique: true });

  // Role catalogue (configuration, not sample data). Upsert keeps it current.
  for (const [key, role] of Object.entries(ROLES)) {
    await db.collection('roles').updateOne(
      { key },
      { $set: { key, label: role.label, permissions: role.permissions, system: true, updatedAt: new Date() }, $setOnInsert: { createdAt: new Date() } },
      { upsert: true },
    );
  }

  if (bootstrapAdmin && !await User.exists({ role: 'admin' })) {
    const firstAdmin = new User({
      User_name: name.trim(),
      Password: hashUserPassword(password),
      Mobile_number: Number(mobile),
      role: 'admin',
      isActive: true,
    });
    await firstAdmin.validate();
    const { _id, ...fields } = firstAdmin.toObject();
    // Keyed on the mobile number so a rerun cannot create a second admin.
    await User.collection.updateOne({ Mobile_number: fields.Mobile_number }, { $setOnInsert: { _id, ...fields } }, { upsert: true });
    if (!await User.exists({ role: 'admin' })) throw new Error('Administrator was not created');
  }

  const created = report.filter(r => r.created).map(r => r.collection);
  console.log('Initialized database %s: %d collections checked, %d created (%s).',
    databaseName, report.length, created.length, created.join(', ') || 'none');
  console.log('Administrator present:', Boolean(await User.exists({ role: 'admin' })));
}

try {
  await initialize();
} catch (error) {
  // Driver errors can contain connection and account details.
  console.error('Database initialization failed. Check the provisioning URI, index permissions and first-admin settings.',
    error.name, typeof error.code === 'number' ? error.code : '', error instanceof Error && !error.name.startsWith('Mongo') ? error.message : '');
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
