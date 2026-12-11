// Repeat-safe database initialisation shared by the CLI script and the
// optional startup step (SK_INITIALIZE_DATABASE=1). It creates missing
// collections and indexes, records the role catalogue and, if configured,
// the first administrator. It never drops, renames or deletes anything and
// creates no products, orders or sample media.

import { ensurePlatformDatabase, platformCounts } from './collections.js';
import { ROLES } from './permissions.js';

export class AdminConfigError extends Error {}

export function adminConfig(env) {
  const { SK_ADMIN_NAME: name, SK_ADMIN_PASSWORD: password, SK_ADMIN_MOBILE: mobile } = env;
  if (!name && !password && !mobile) return null;
  if (!name?.trim() || !password || password.length < 16 || !/^[6-9][0-9]{9}$/.test(mobile ?? '')) {
    throw new AdminConfigError('Invalid administrator configuration (name, 10-digit mobile and a 16+ character password are required).');
  }
  return { name: name.trim(), password, mobile: Number(mobile) };
}

/**
 * deps: { db, models: Mongoose models with createIndexes(), User, hashUserPassword, expectedName }
 * Returns a summary that is safe to log (no credentials, no personal data).
 */
export async function initializeDatabase({ db, models, User, hashUserPassword, expectedName, env = process.env }) {
  const admin = adminConfig(env);
  for (const model of models) await model.createIndexes();
  const report = await ensurePlatformDatabase(db, { expectedName });
  // Calendar centres keep their own import key.
  await db.collection('centers').createIndex({ importKey: 1 }, { unique: true });

  // Role catalogue (configuration, not sample data). Upsert keeps it current.
  const now = new Date();
  for (const [key, role] of Object.entries(ROLES)) {
    await db.collection('roles').updateOne(
      { key },
      { $set: { key, label: role.label, permissions: role.permissions, system: true, updatedAt: now }, $setOnInsert: { createdAt: now } },
      { upsert: true },
    );
  }

  let adminCreated = false;
  if (admin && !await User.exists({ role: 'admin' })) {
    const firstAdmin = new User({
      User_name: admin.name,
      Password: hashUserPassword(admin.password),
      Mobile_number: admin.mobile,
      role: 'admin',
      isActive: true,
    });
    await firstAdmin.validate();
    const { _id, ...fields } = firstAdmin.toObject();
    // Keyed on the mobile number so a rerun cannot create a second admin.
    const result = await User.collection.updateOne({ Mobile_number: fields.Mobile_number }, { $setOnInsert: { _id, ...fields } }, { upsert: true });
    adminCreated = result.upsertedCount === 1;
  }

  return {
    database: db.databaseName,
    collectionsChecked: report.length,
    collectionsCreated: report.filter(r => r.created).map(r => r.collection),
    administratorPresent: Boolean(await User.exists({ role: 'admin' })),
    administratorCreated: adminCreated,
    counts: await platformCounts(db),
  };
}
