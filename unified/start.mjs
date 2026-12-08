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
let hasDatabase = mode === 'embedded' || (fresh && Boolean(process.env.SK_FRESH_DATABASE_URI));

function clearDatabaseEnvironment() {
  for (const key of ['MONGO_URI', 'MONGODB_URI', 'MONGODB_DB', 'DATABASE_URL']) delete process.env[key];
  if (fresh) {
    delete process.env.SK_SNAPSHOT_URI;
    delete process.env.SK_FRESH_DATABASE_URI;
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

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '0.0.0.0', resolve);
  });
  console.log('Unified Next.js server and storefront API listening on port ' + port);
  if(hasDatabase&&process.env.SK_MEDIA_PREFLIGHT==='1'){
    // Explicitly enabled read-only inventory + synthetic storage probe, no legacy deletion.
    void (async()=>{try{
      const [{default:mongoose},{default:cloudinary},{maintenanceCounts,probePrivateStorage}]=await Promise.all([import('../IDBackend/node_modules/mongoose/index.js'),import('../IDBackend/utils/cloudinary.js'),import('../IDBackend/utils/mediaMaintenance.js')]);
      const counts=await maintenanceCounts(mongoose.connection.db);console.log('SK media inventory: '+JSON.stringify(counts));
      const probe=await probePrivateStorage(cloudinary);console.log('SK Cloudinary preflight: '+JSON.stringify(probe));
    }catch{console.error('SK media preflight failed; no existing media changed.')}})();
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
      autoIndex: fresh,
      autoCreate: fresh,
      serverSelectionTimeoutMS: 10000,
      maxPoolSize: 8,
    });
    if (fresh) {
      await Promise.all(Object.values(mongoose.models).map(model => model.init()));
      await createFirstAdmin(mongoose);
      try {
        const { publishStarterWeddingPdfs } = await import('./starter-wedding-pdfs.mjs');
        await publishStarterWeddingPdfs(mongoose.connection);
      } catch {
        console.error('Starter wedding PDFs could not be published.');
      }
      try {
        const { importPrintCatalogue } = await import('./import-print-catalogue.mjs');
        await importPrintCatalogue(mongoose.connection, mongoose.mongo.BSON.EJSON);
      } catch (error) {
        console.error('Print catalogue import failed:', error.name, error.code ?? '');
      }
      try {
        const { publishStarterInvitations } = await import('./starter-invitations.mjs');
        await publishStarterInvitations(mongoose.connection.db);
      } catch {
        console.error('Starter invitation themes could not be published.');
      }
    }
  } catch (error) {
    await mongoose.disconnect().catch(() => {});
    throw error;
  }
  const uploadsDirectory = fileURLToPath(new URL('../IDBackend/uploads/', import.meta.url));
  return {
    store: createStoreApp({ uploadsDirectory }),
    databaseReady: createDatabaseReadiness(() => {
      if (mongoose.connection.readyState !== 1) throw new Error('Database disconnected');
      return mongoose.connection.db.command({ ping: 1 }, { maxTimeMS: 1500 });
    }),
  };
}

async function createFirstAdmin(mongoose) {
  const { SK_ADMIN_NAME: name, SK_ADMIN_PASSWORD: password, SK_ADMIN_MOBILE: mobile } = process.env;
  if (!(name || password || mobile)) return;
  if (!name?.trim() || !password || password.length < 16 || !/^[6-9][0-9]{9}$/.test(mobile ?? '')) {
    throw new Error('Provide a name, strong password and ten-digit mobile number for the first admin.');
  }
  const { default: User, hashUserPassword } = await import('../IDBackend/models/User.js');
  if (await User.exists({ role: 'admin' })) return;
  const firstAdmin = new User({
    User_name: name.trim(),
    Password: hashUserPassword(password),
    Mobile_number: Number(mobile),
    role: 'admin',
  });
  await User.updateOne(
    { _id: new mongoose.Types.ObjectId('000000000000000000000001') },
    { $setOnInsert: firstAdmin.toObject({ transform: (_document, value) => { delete value._id; return value; } }) },
    { upsert: true },
  );
}
