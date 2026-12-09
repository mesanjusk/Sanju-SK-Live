#!/usr/bin/env node
// Read-only deployment check. It never logs in, follows external redirects,
// calls write endpoints, or prints response payloads.
import { pathToFileURL } from 'node:url';

const ORIGIN = 'https://www.sanjusk.in';
const SHA = /^[0-9a-f]{40}$/;
const healthPath = '/api/health';
const normalPaths = [
  ['/', 'html'], ['/calendar', 'html'], ['/wedding-pdfs', 'html'],
  ['/invitations', 'html'], ['/track-order', 'html'], ['/sign-in', 'html'],
  ['/api/sk-unified/catalogue', 'json'], ['/_sk-store/api/orders/config', 'json'],
];
const guardedPaths = [
  ['/api/admin/pdf-templates/upload', 403],
  ['/api/admin/theme-assets/upload', 403],
  ['/_sk-store/api/assets', 401],
];

export async function smokeLive(expectedCommit, { fetchImpl = fetch } = {}) {
  if (!SHA.test(expectedCommit)) throw Error('Provide the exact 40-character deployment commit SHA.');
  const run = async (label, path, method, validate) => {
    try {
      const res = await fetchImpl(new URL(path, ORIGIN), {
        method, redirect: 'manual', signal: AbortSignal.timeout(15000),
        headers: { 'Cache-Control': 'no-cache' },
      });
      try {
        return { label, status: res.status, ok: Boolean(await validate(res)) };
      } finally {
        if (!res.bodyUsed) await res.body?.cancel();
      }
    } catch { return { label, status: null, ok: false }; }
  };
  const health = await run('Live commit and MongoDB readiness', healthPath, 'GET', async (r) => {
    if (r.status !== 200 || !r.headers.get('content-type')?.includes('application/json')) return false;
    const value = await r.json();
    return value.ok === true && value.platform === 'render' && value.commit === expectedCommit
      && value.mode === 'fresh' && value.database === 'ready' && value.databaseConfigured === true;
  });
  // Smoke tests against a different revision are not evidence for the requested deploy.
  if (!health.ok) return [health];

  return [health, ...await Promise.all([
    run('Health HEAD', healthPath, 'HEAD', r => r.status === 200),
    ...normalPaths.map(([path, content]) => run(path, path, 'GET',
      r => r.status === 200 && r.headers.get('content-type')?.includes(content))),
    ...guardedPaths.map(([path, code]) => run(path, path, 'GET', r => r.status === code)),
    run('Signed-out E-Invite workspace redirects to its login', '/einvite-studio', 'GET', r => {
      const location = r.headers.get('location');
      if (![302, 303, 307, 308].includes(r.status) || !location) return false;
      const target = new URL(location, ORIGIN);
      return target.origin === ORIGIN && target.pathname === '/login'
        && target.searchParams.get('next') === '/admin?tab=einvite';
    }),
  ])];
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const report = await smokeLive(process.argv[2]);
    for (const row of report) console.log(`${row.ok ? 'PASS' : 'FAIL'} ${row.label} [${row.status ?? 'network error'}]`);
    process.exitCode = report.every(row => row.ok) ? 0 : 1;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 2;
  }
}
