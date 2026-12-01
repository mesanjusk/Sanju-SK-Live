import mongoose from 'mongoose';
import { auditMigration } from '../utils/migration-audit.mjs';

const { MongoClient, BSON } = mongoose.mongo;
const sources = [
  ['website', 'SK_WEBSITE_SOURCE_URI', 'SK_WEBSITE_SOURCE_DB'],
  ['calendar', 'SK_CALENDAR_SOURCE_URI', 'SK_CALENDAR_SOURCE_DB'],
  ['einvite', 'SK_EINVITE_SOURCE_URI', 'SK_EINVITE_SOURCE_DB'],
];

async function withDatabase(url, name, action) {
  const client = new MongoClient(url, { serverSelectionTimeoutMS: 10000, maxPoolSize: 2 });
  try {
    await client.connect();
    return await action(client.db(name));
  } finally {
    await client.close();
  }
}

async function main() {
  const required = ['SK_MIGRATION_TARGET_URI', ...sources.flatMap(([, uri, name]) => [uri, name])];
  const missing = required.filter(key => !process.env[key]);
  if (missing.length) {
    console.error('Missing audit configuration: ' + missing.join(', '));
    process.exitCode = 1;
    return;
  }

  const startedAt = new Date().toISOString();
  const reports = [];
  await withDatabase(process.env.SK_MIGRATION_TARGET_URI, 'sanjusk', async target => {
    for (const [owner, uri, name] of sources) {
      try {
        reports.push(await withDatabase(process.env[uri], process.env[name], source =>
          auditMigration({ source, target, owner, EJSON: BSON.EJSON, includeDuplicates: true })));
      } catch {
        reports.push({ owner, matches: false, issue: 'Source or target audit failed' });
      }
    }
  });
  console.log(JSON.stringify({ startedAt, finishedAt: new Date().toISOString(), reports }, null, 2));
  if (reports.some(report => !report.matches)) process.exitCode = 2;
}

main().catch(() => {
  console.error('Unable to audit the shared database. Check connectivity and read permissions.');
  process.exitCode = 1;
});
