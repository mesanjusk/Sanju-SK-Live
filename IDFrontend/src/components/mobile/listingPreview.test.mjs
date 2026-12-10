import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { listingPreviewCandidates } from '../../utils/media.js';

test('a missing primary transformation/original can fall through to the next published photo', () => {
  const old = 'https://res.cloudinary.com/legacy/image/upload/v12/card.jpg';
  const current = 'https://res.cloudinary.com/current/image/upload/v20/card.png';
  const legacy = 'https://example.com/legacy.jpg';
  assert.deepEqual(listingPreviewCandidates({ images: [null, old, '', current, old], imageUrl: legacy }), [
    old.replace('/upload/', '/upload/f_auto,q_auto:good,w_540/'), old,
    current.replace('/upload/', '/upload/f_auto,q_auto:good,w_540/'), current, legacy,
  ]);
});

test('empty and duplicate sources do not create preview requests', () => {
  const direct = 'https://example.com/photo.jpg';
  assert.deepEqual(listingPreviewCandidates({ images: [], imageUrl: direct }), [direct]);
  assert.deepEqual(listingPreviewCandidates({ images: [direct, direct], imageUrl: direct }), [direct]);
  assert.deepEqual(listingPreviewCandidates({ images: [null, {}, '  '] }), []);
});

test('photo failures advance candidates, then retain a compact accessible product link', () => {
  const card = readFileSync(new URL('./PinterestPinCard.jsx',import.meta.url),'utf8');
  const css = readFileSync(new URL('./pinterest-storefront.css',import.meta.url),'utf8');
  assert.match(card,/onError=\{\(\)=>\{setLoaded\(false\);setAttempt\(i=>i\+1\)/);
  assert.match(card,/sk-pin-cover-wrap--text/);
  assert.match(card,/aria-label=\{'Open ' \+ title\}/);
  assert.match(card,/sk-pin-text-cover[^\n]+View details/);
  assert.match(css,/\.sk-pin-cover-wrap--text \.sk-pin-cover \{aspect-ratio:auto;min-height:52px/);
  assert.match(css,/\.sk-pin-masonry \{columns:2;/);
});
