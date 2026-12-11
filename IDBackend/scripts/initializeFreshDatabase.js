import mongoose from 'mongoose';
import { configureSharedDatabase } from '../../unified/shared-database.mjs';

async function initialize() {
  const { uri, databaseName } = configureSharedDatabase(
    { MONGODB_URI: process.env.SK_PROVISIONING_MONGODB_URI }, mongoose.mongo.MongoClient, true,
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
  for (const model of Object.values(mongoose.models)) {
    await model.createIndexes();
  }
  await db.collection('centers').createIndex({ importKey: 1 }, { unique: true });
  await db.collection('assets').createIndex({ assetUuid: 1 }, { unique: true, sparse: true });
  await db.collection('print_templates').createIndex({ designUuid: 1 }, { unique: true, sparse: true });
  await db.collection('print_templates').createIndex({ templateUuid: 1 }, { unique: true, sparse: true });
  await db.collection('print_template_revisions').createIndex({ revisionUuid: 1 }, { unique: true, sparse: true });
  await db.collection('assets').createIndex({ originalUrl: 1, visibility: 1, status: 1 });
  await db.collection('assets').createIndex({ checksum: 1, visibility: 1, status: 1, resourceType: 1 });

  if (bootstrapAdmin && !await User.exists({ role: 'admin' })) {
    const firstAdmin = new User({
      _id: new mongoose.Types.ObjectId('000000000000000000000001'),
      User_name: name.trim(),
      Password: hashUserPassword(password),
      Mobile_number: Number(mobile),
      role: 'admin',
    });
    await firstAdmin.validate();
    const { _id, ...fields } = firstAdmin.toObject();
    await User.collection.updateOne({ _id }, { $setOnInsert: fields }, { upsert: true });
    if (!await User.exists({ role: 'admin' })) throw new Error('Administrator was not created');
  }
  console.log('Initialized %s indexes. Administrator present:', databaseName, Boolean(await User.exists({ role: 'admin' })));
}

try {
  await initialize();
} catch (error) {
  // Driver errors can contain connection and account details.
  console.error('Database initialization failed. Check the provisioning URI, index permissions and first-admin settings.',
    error.name, typeof error.code === 'number' ? error.code : '');
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
