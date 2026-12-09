import test from 'node:test';
import assert from 'node:assert/strict';
import { smokeLive } from '../scripts/smoke-sanjusk-live.mjs';

const commit = 'a'.repeat(40);
const ready = { ok: true, platform: 'render', commit, mode: 'fresh', database: 'ready', databaseConfigured: true };

function mock({ health = ready, wrongRedirect, catalogueAsHtml } = {}) {
  const seen = [];
  const fetchImpl = async (url, options) => {
    const path = url.pathname;
    seen.push(path);
    assert.equal(url.origin, 'https://www.sanjusk.in');
    assert.equal(options.redirect, 'manual');
    assert.equal(Object.hasOwn(options.headers, 'Authorization'), false);
    if (path === '/api/health') return options.method === 'HEAD' ? new Response() : Response.json(health);
    if (path === '/einvite-studio') return new Response(null, { status: 307,
      headers: { location: wrongRedirect || '/login?next=%2Fadmin%3Ftab%3Deinvite' } });
    if (path === '/_sk-store/api/assets') return new Response(null, { status: 401 });
    if (path.startsWith('/api/admin/')) return new Response(null, { status: 403 });
    if (path.includes('/api/') && !(path.endsWith('/catalogue') && catalogueAsHtml)) return Response.json({});
    return new Response('<!doctype html>', { headers: { 'content-type': 'text/html' } });
  };
  return { fetchImpl, seen };
}

test('valid deployment validates both public JSON and signed-out route isolation using reads only', async () => {
  const { fetchImpl } = mock();
  const report = await smokeLive(commit, { fetchImpl });
  assert.equal(report.length, 14);
  assert.ok(report.every(row => row.ok));
});

test('old SHA or wrong database mode stop all follow-up checks', async () => {
  await assert.rejects(smokeLive('short'), /40-character/);
  for (const health of [{ ...ready, commit: 'b'.repeat(40) }, { ...ready, mode: 'embedded' }]) {
    const { fetchImpl, seen } = mock({ health });
    assert.deepEqual(await smokeLive(commit, { fetchImpl }),
      [{ label: 'Live commit and MongoDB readiness', status: 200, ok: false }]);
    assert.deepEqual(seen, ['/api/health']);
  }
});

test('an HTML fallback or off-origin sign-in does not pass the API or guest check', async () => {
  const report = await smokeLive(commit, mock({ wrongRedirect: 'https://example.com/login?next=%2Fadmin%3Ftab%3Deinvite', catalogueAsHtml: true }));
  assert.deepEqual(report.filter(r => !r.ok).map(r => r.label), [
    '/api/sk-unified/catalogue', 'Signed-out E-Invite workspace redirects to its login',
  ]);
});
