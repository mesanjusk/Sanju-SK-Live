import assert from 'node:assert/strict';
import test from 'node:test';
import { canReviewDefaultArtwork, readDefaultArtworkReview } from '../lib/default-artwork-review.mjs';

test('review verifies the dedicated cookie through the verified workspace, and fails closed', async () => {
  const args = { mode: 'fresh', port: '3001', token: 'head.body.signed' };
  let calls = 0;
  const fetcher = async (url, options) => {
    calls++;
    assert.equal(url, 'http://127.0.0.1:3001/_sk-store/api/pdf-studio-auth/calendar-review/verify');
    assert.equal(options.cache, 'no-store');
    assert.equal(options.headers.Authorization, 'Bearer head.body.signed');
    return Response.json({ ok: true });
  };
  assert.equal(await canReviewDefaultArtwork({ ...args, mode: 'standalone', fetcher }), false);
  assert.equal(await canReviewDefaultArtwork({ ...args, token: 'no', fetcher }), false);
  assert.equal(await canReviewDefaultArtwork({ ...args, port: '99999', fetcher }), false);
  assert.equal(calls, 0);
  assert.equal(await canReviewDefaultArtwork({ ...args, fetcher }), true);
  for (const status of [401, 403, 503]) {
    assert.equal(await canReviewDefaultArtwork({ ...args, fetcher: async () => new Response(null, {status}) }), false);
  }
  assert.equal(await canReviewDefaultArtwork({ ...args, fetcher: async () => Response.json({ok: 'true'}) }), false);
});

test('metadata-only review preserves format slots and uses approved six-page default fallback', async () => {
  const collection = {find(filter, options) {
    const ids = filter._id.$in;
    assert.equal(ids.length, 38);
    assert.ok(ids.every(id => /^(?:3:)?(?:wall:)?default:(?:all|\d+)$/.test(id)));
    assert.deepEqual(options.projection, {_id:1, approved:1, width:1, height:1});
    return {limit(size) {
      assert.equal(size, 38);
      return {toArray: async () => [
        {_id:'default:0',approved:false,width:800,height:800},
        {_id:'default:all',approved:true,width:3000,height:2000,data:'excluded'},
        {_id:'3:wall:default:0',approved:false,width:0,height:80},
      ]};
    }};
  }};
  const result = await readDefaultArtworkReview(collection);
  assert.deepEqual(result.map(d => [d.type, d.format, d.slots.length]),
    [['table','3',6],['table','6',12],['wall','3',6],['wall','6',12]]);
  assert.equal(result[0].slots[0].status, 'missing');
  assert.deepEqual(result[1].slots[0], { label:'JANUARY', status:'approved', dimensions:[3000,2000], usesSharedFallback:true });
  assert.deepEqual(result[2].slots[0], { label:'JAN–FEB', status:'unapproved', dimensions:null, usesSharedFallback:false });
  assert.ok(!JSON.stringify(result).includes('excluded'));
});
