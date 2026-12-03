import mongoose from 'mongoose';
import { parseArgs } from 'node:util';
import { copySnapshot, destinationCollection, planCopy } from '../utils/migration-copy.mjs';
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
  const { values } = parseArgs({ options: { 'copy-snapshot': { type: 'boolean' } } });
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
    if (values['copy-snapshot']) {
      const names = new Set();
      for (const [owner, uri, name] of sources) {
        await withDatabase(process.env[uri], process.env[name], async source => {
          if (source.databaseName === target.databaseName) throw new Error('Source and destination database names must differ');
          const collections = await planCopy({ source, target, owner });
          if (!collections.length) throw new Error('No collections in backup for ' + owner);
          for (const collection of collections) {
            const destination = destinationCollection(owner, collection.name);
            if (names.has(destination)) throw new Error('Duplicate destination collection: ' + destination);
            names.add(destination);
          }
        });
      }
      for (const [owner, uri, name] of sources) {
        await withDatabase(process.env[uri], process.env[name], source =>
          copySnapshot({ source, target, owner, EJSON: BSON.EJSON }));
      }
    }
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
  console.error('Shared database operation stopped. Check connectivity, permissions and collection ownership.');
  process.exitCode = 1;
});
