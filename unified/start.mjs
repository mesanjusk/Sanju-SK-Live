import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { storeRequestTarget, opensOnlineCheckout } from './store-routing.mjs';
import { configureSharedDatabase } from './shared-database.mjs';
import { validateRuntime } from './runtime-mode.mjs';
import { emptyStore } from './empty-store.mjs';
import { createDatabaseReadiness, sendProductionHealth } from './production-health.mjs';

const { mode } = JSON.parse(readFileSync(new URL('./sk-build.json', import.meta.url), 'utf8'));
validateRuntime(mode, process.env);
const fresh = mode === 'fresh';
let hasDatabase = mode === 'embedded' || (fresh && Boolean(process.env.MONGODB_URI));

function clearDatabaseEnvironment() {
  for (const key of ['MONGO_URI', 'MONGODB_URI', 'MONGODB_DB', 'DATABASE_URL']) delete process.env[key];
  if (fresh) {
    delete process.env.SK_SNAPSHOT_URI;
  }
}

if (!hasDatabase) clearDatabaseEnvironment();

if (mode === 'preview') {
  // Preview data is explicitly read through SK_SNAPSHOT_URI. Do not connect app write clients.
  process.env.NEXT_PUBLIC_SK_PREVIEW = '1';
  process.argv.splice(2, 0, 'start', '-H', '0.0.0.0');
  await import('next/dist/bin/next');
} else {
  try {
    await startEmbedded();
  } catch {
    console.error('The storefront failed to start. Check database access, dependencies and administrator settings.');
    process.exit(1);
  }
}

async function startEmbedded() {
  const { values } = parseArgs({ options: { port: { type: 'string', short: 'p' } } });
  const port = Number(values.port ?? process.env.PORT ?? 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid HTTP port.');
  process.env.SK_EMBEDDED_PORT = String(port);
  process.env.PUBLIC_ORIGIN ||= 'https://www.sanjusk.in';
  let store = emptyStore;
  let databaseReady;
  if (hasDatabase) {
    try {
      ({ store, databaseReady } = await connectStore());
    } catch (error) {
      if (!fresh) throw error;
      hasDatabase = false;
      clearDatabaseEnvironment();
      const reason = error?.code === 18 ? 'authentication rejected'
        : error?.code === 13 ? 'insufficient database permissions'
        : error?.name === 'MongoServerSelectionError' ? 'database connection timed out'
        : 'database setup failed';
      console.error('Fresh storefront database unavailable: ' + reason);
    }
  }
  const { default: next } = await import('next');
  const frontend = next({ dev: false, hostname: '0.0.0.0', port });
  await frontend.prepare();
  const handleNext = frontend.getRequestHandler();
  const server = createServer((req, res) => {
    if (['GET', 'HEAD'].includes(req.method) &&
        req.url.split('?', 1)[0].replace(/\/+$/, '') === '/api/health') {
      void sendProductionHealth(req, res, { databaseReady, mode, env: process.env });
      return;
    }
    const target = storeRequestTarget(req.url);
    if (opensOnlineCheckout(target ?? req.url, req.method)) {
      res.writeHead(410, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ message: 'New orders are placed through WhatsApp.' }));
      return;
    }
    if (!hasDatabase && (!['GET', 'HEAD'].includes(req.method) ||
        req.url.startsWith('/api/auth/') || req.url.startsWith('/calendar/api/'))) {
      res.writeHead(503, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ message: 'Account and upload tools will open when setup is complete.' }));
      return;
    }
    if (target) {
      req.url = target;
      store(req, res);
      return;
    }
    void handleNext(req, res).catch(() => {
      if (!res.headersSent) res.writeHead(500);
      res.end();
    });
  });

  // One-time, repeat-safe copy of the old website database into web_*
  // collections of the shared MIS database. Insert-only; runs before
  // initialisation so copied accounts keep their ids.
  const websiteCopy = hasDatabase ? copyOldWebsiteDatabase() : Promise.resolve();
  // Wedding websites get their collections before the first visitor arrives: the
  // shared cluster has a limit of 500, and a visit makes other shop tools create
  // theirs. A slow or failed set-up never keeps the site closed.
  if (hasDatabase) await within(websiteCopy.then(prepareWeddingWebsites), 20_000);

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '0.0.0.0', resolve);
  });
  console.log('Unified Next.js server and storefront API listening on port ' + port);
  if (hasDatabase && process.env.SK_INITIALIZE_DATABASE === '1') {
    // Opt-in, repeat-safe initialisation (collections, indexes, role catalogue,
    // first admin from SK_ADMIN_*). Never deletes. Runs after the server is up
    // so a permissions problem cannot take the site down.
    void (async () => {
      await websiteCopy;
      try {
        const [{ default: mongoose }, { initializeDatabase }, { default: User, hashUserPassword }] = await Promise.all([
          import('../IDBackend/node_modules/mongoose/index.js'),
          import('../IDBackend/platform/initialize.js'),
          import('../IDBackend/models/User.js'),
        ]);
        const summary = await initializeDatabase({
          db: mongoose.connection.db,
          models: Object.values(mongoose.models),
          User,
          hashUserPassword,
          expectedName: mongoose.connection.db.databaseName,
        });
        console.log('SK database initialised: ' + JSON.stringify(summary));
      } catch (error) {
        // Driver messages are printed with connection details masked.
        const { dbErrorText } = await import('../IDBackend/utils/dbErrorText.mjs');
        const reason = error?.code === 13 ? 'the database account cannot create collections or indexes; run npm run db:initialize with a provisioning account'
          : error?.name === 'AdminConfigError' ? error.message
          : dbErrorText(error);
        console.error('SK database initialisation failed: ' + reason + '. Nothing was deleted.');
      }
    })();
  }
  if(hasDatabase&&process.env.SK_MEDIA_PREFLIGHT==='1'){
    // Explicitly enabled read-only inventory + synthetic storage probe, no legacy deletion.
    void (async()=>{try{
      const [{default:mongoose},{default:cloudinary},{maintenanceCounts,probePrivateStorage}]=await Promise.all([import('../IDBackend/node_modules/mongoose/index.js'),import('../IDBackend/utils/cloudinary.js'),import('../IDBackend/utils/mediaMaintenance.js')]);
      const counts=await maintenanceCounts(mongoose.connection.db);console.log('SK media inventory: '+JSON.stringify(counts));
      const probe=await probePrivateStorage(cloudinary);console.log('SK Cloudinary preflight: '+JSON.stringify(probe));
    }catch{console.error('SK media preflight failed; no existing media changed.')}})();
  }
}

/** Wait for the work, but no longer than `ms`; it then carries on in the background. */
async function within(work, ms) {
  let timer;
  await Promise.race([work, new Promise((resolve) => { timer = setTimeout(resolve, ms); })]);
  clearTimeout(timer);
}

// Wedding websites in the shop: indexes, and the first designs once per database.
// Insert-only, so designs that staff changed or deleted stay that way.
async function prepareWeddingWebsites() {
  try {
    const [{ default: mongoose }, { prefixedDb }, { ensureWebsiteIndexes }, { publishStarterWebsites }] = await Promise.all([
      import('../IDBackend/node_modules/mongoose/index.js'),
      import('../IDBackend/utils/collectionPrefix.mjs'),
      import('../IDBackend/platform/websites.js'),
      import('./starter-websites.mjs'),
    ]);
    const db = prefixedDb(mongoose.connection.db, process.env);
    const failed = await ensureWebsiteIndexes(db);
    if (failed.length) console.error('SK wedding websites: some indexes were not created: ' + failed.join('; '));
    const result = await publishStarterWebsites(db);
    if (!result.skipped) console.log('SK wedding websites: first designs added: ' + JSON.stringify(result));
  } catch (error) {
    const { dbErrorText } = await import('../IDBackend/utils/dbErrorText.mjs');
    console.error('SK wedding websites could not be prepared: ' + dbErrorText(error) + '. Nothing was deleted; it is tried again at the next start.');
  }
}

async function copyOldWebsiteDatabase() {
  const sourceUri = process.env.SK_COPY_SOURCE_URI;
  if (!sourceUri || process.env.SK_COLLECTION_PREFIX !== 'web_') return;
  let client;
  try {
    const [{ default: mongoose }, { copyWebsiteIntoMis }, { WEBSITE_DATABASES }] = await Promise.all([
      import('../IDBackend/node_modules/mongoose/index.js'),
      import('../IDBackend/utils/copyWebsiteIntoMis.mjs'),
      import('../IDBackend/utils/collectionPrefix.mjs'),
    ]);
    const { MongoClient } = mongoose.mongo;
    const sourceName = new MongoClient(sourceUri).options.dbName;
    if (!WEBSITE_DATABASES.includes(sourceName)) throw Object.assign(new Error(), { name: 'SourceMustNameSanjusk' });
    client = await new MongoClient(sourceUri, { serverSelectionTimeoutMS: 10000, maxPoolSize: 2 }).connect();
    const report = await copyWebsiteIntoMis({ source: client.db(sourceName), target: mongoose.connection.db, apply: true });
    console.log('SK website copy into MIS: ' + JSON.stringify(report.collections.map(r =>
      ({ c: r.target, source: r.sourceCount, inserted: r.inserted, after: r.targetAfter, ...(r.error ? { error: r.error } : {}) }))));
    if (report.failed) console.error('SK website copy into MIS: ' + report.failed + ' collection(s) could not be copied (see error above). Nothing was deleted; safe to retry.');
  } catch (error) {
    // Driver messages are printed with connection details masked.
    const { dbErrorText } = await import('../IDBackend/utils/dbErrorText.mjs');
    console.error('SK website copy into MIS failed: ' + dbErrorText(error) + '. Nothing was deleted; safe to retry.');
  } finally {
    await client?.close().catch(() => {});
  }
}

async function connectStore() {
  const { MongoClient } = await import('mongodb');
  const { uri, databaseName } = configureSharedDatabase(process.env, MongoClient, fresh);
  const [{ createStoreApp }, { default: mongoose }] = await Promise.all([
    import('../IDBackend/app.js'),
    import('../IDBackend/node_modules/mongoose/index.js'),
  ]);
  try {
    await mongoose.connect(uri, {
      dbName: databaseName,
      autoIndex: false,
      autoCreate: false,
      serverSelectionTimeoutMS: 10000,
      maxPoolSize: 8,
    });
  } catch (error) {
    await mongoose.disconnect().catch(() => {});
    throw error;
  }
  // web_ collection names while sharing the MIS database (no-op otherwise).
  const { installCollectionPrefix } = await import('../IDBackend/utils/collectionPrefix.mjs');
  installCollectionPrefix(mongoose.connection);
  const uploadsDirectory = fileURLToPath(new URL('../IDBackend/uploads/', import.meta.url));
  return {
    store: createStoreApp({ uploadsDirectory }),
    databaseReady: createDatabaseReadiness(() => {
      if (mongoose.connection.readyState !== 1) throw new Error('Database disconnected');
      return mongoose.connection.db.command({ ping: 1 }, { maxTimeMS: 1500 });
    }),
  };
}
