// One-time copy of the website database into web_* collections in MIS.
//
// Dry run (default, writes nothing):
//   SK_COPY_SOURCE_URI=<website db uri naming sanjusk> SK_COPY_TARGET_URI=<MIS uri naming the MIS db> \
//     node scripts/copy-website-into-mis.mjs
// Apply (insert-only, repeat-safe):
//   ... node scripts/copy-website-into-mis.mjs --apply COPY-WEBSITE-INTO-MIS
import mongoose from 'mongoose';
import { copyWebsiteIntoMis } from '../utils/copyWebsiteIntoMis.mjs';
import { WEBSITE_DATABASES } from '../utils/collectionPrefix.mjs';

const [flag, confirm, ...rest] = process.argv.slice(2);
const apply = flag === '--apply';
if (rest.length || (flag && !apply) || (apply && confirm !== 'COPY-WEBSITE-INTO-MIS')) {
  console.error('Usage: node scripts/copy-website-into-mis.mjs [--apply COPY-WEBSITE-INTO-MIS]');
  process.exit(2);
}
const { MongoClient } = mongoose.mongo;
const sourceUri = process.env.SK_COPY_SOURCE_URI;
const targetUri = process.env.SK_COPY_TARGET_URI;
let sourceClient;
let targetClient;
try {
  if (!sourceUri || !targetUri) throw Error('Set SK_COPY_SOURCE_URI and SK_COPY_TARGET_URI');
  const sourceName = new MongoClient(sourceUri).options.dbName;
  const targetName = new MongoClient(targetUri).options.dbName;
  if (!WEBSITE_DATABASES.includes(sourceName)) throw Error('Source URI must name sanjusk or sanjusk_fresh');
  if (WEBSITE_DATABASES.includes(targetName) || targetName === 'test') throw Error('Target URI must name the MIS database');
  sourceClient = await new MongoClient(sourceUri, { readPreference: 'secondaryPreferred' }).connect();
  targetClient = await new MongoClient(targetUri).connect();
  const report = await copyWebsiteIntoMis({
    source: sourceClient.db(sourceName), target: targetClient.db(targetName), apply,
    log: (row) => console.log(JSON.stringify(row)),
  });
  console.log(apply ? 'Copy finished.' : 'Dry run only: nothing was written.', JSON.stringify({ collections: report.collections.length }));
} catch (error) {
  // Never print driver messages: they can include connection details.
  console.error('Copy failed:', error?.message?.startsWith('Set ') || error?.message?.includes('URI') ? error.message : (error?.name || 'Error') + ' ' + (error?.code || ''));
  process.exitCode = 1;
} finally {
  await sourceClient?.close().catch(() => {});
  await targetClient?.close().catch(() => {});
}
