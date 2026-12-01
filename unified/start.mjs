import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { storeRequestTarget, opensOnlineCheckout } from './store-routing.mjs';
import { configureSharedDatabase } from './shared-database.mjs';

const enabled = process.env.SK_STORE_RUNTIME === 'embedded';
if (!enabled) {
  if (process.env.NEXT_PUBLIC_SK_STORE_EMBEDDED === '1') {
    throw new Error('The embedded storefront build requires SK_STORE_RUNTIME=embedded.');
  }
  process.argv.splice(2, 0, 'start', '-H', '0.0.0.0');
  await import('next/dist/bin/next');
} else {
  try {
    await startEmbedded();
  } catch {
    console.error('Embedded storefront failed to start. Check dependencies, database access and runtime settings.');
    process.exit(1);
  }
}

async function startEmbedded() {
  if (process.env.NEXT_PUBLIC_SK_STORE_EMBEDDED !== '1' ||
      process.env.NEXT_PUBLIC_SK_PREVIEW === '1' ||
      !process.env.JWT_SECRET) {
    throw new Error('Embedded storefront configuration is incomplete.');
  }

  const { values } = parseArgs({ options: { port: { type: 'string', short: 'p' } } });
  const port = Number(values.port ?? process.env.PORT ?? 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid HTTP port.');
  const { MongoClient } = await import('mongodb');
  const { uri, databaseName } = configureSharedDatabase(process.env, MongoClient);
  const [{ default: next }, { createStoreApp }, { default: mongoose }] = await Promise.all([
    import('next'),
    import('../IDBackend/app.js'),
    import('../IDBackend/node_modules/mongoose/index.js'),
  ]);

  process.env.SK_EMBEDDED_PORT = String(port);
  const frontend = next({ dev: false, hostname: '0.0.0.0', port });
  await frontend.prepare();
  await mongoose.connect(uri, {
    dbName: databaseName,
    autoIndex: false,
    autoCreate: false,
    serverSelectionTimeoutMS: 10000,
    maxPoolSize: 8,
  });

  const handleNext = frontend.getRequestHandler();
  const uploadsDirectory = fileURLToPath(new URL('../IDBackend/uploads/', import.meta.url));
  const store = createStoreApp({ uploadsDirectory });
  const server = createServer((req, res) => {
    const target = storeRequestTarget(req.url);
    if (opensOnlineCheckout(target ?? req.url, req.method)) {
      res.writeHead(410, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ message: 'New orders are placed through WhatsApp.' }));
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
}
