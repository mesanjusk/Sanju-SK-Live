// Keep a single driver operation in flight when a database outage lasts longer
// than an HTTP probe. Never expose driver errors or connection details.
export function createDatabaseReadiness(ping, timeoutMs = 2000) {
  let pending;
  return async function databaseReady() {
    if (!pending) {
      pending = Promise.resolve().then(ping).then(() => true, () => false)
        .finally(() => { pending = undefined; });
    }
    let timer;
    try {
      return await Promise.race([
        pending,
        new Promise(resolve => { timer = setTimeout(resolve, timeoutMs, false); }),
      ]);
    } finally {
      clearTimeout(timer);
    }
  };
}

export async function sendProductionHealth(req, res, { databaseReady, mode, env }) {
  const ok = databaseReady ? await databaseReady() : false;
  const body = {
    ok,
    service: 'sanjusk-unified',
    platform: env.VERCEL ? 'vercel' : env.RENDER ? 'render' : 'node',
    commit: env.VERCEL_GIT_COMMIT_SHA ?? env.RENDER_GIT_COMMIT ?? null,
    mode,
    database: ok ? 'ready' : 'unavailable',
    ...(mode === 'fresh' ? { databaseConfigured: Boolean(env.SK_FRESH_DATABASE_URI) } : {}),
  };
  res.writeHead(ok ? 200 : 503, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store, max-age=0',
  });
  res.end(req.method === 'HEAD' ? undefined : JSON.stringify(body));
}
