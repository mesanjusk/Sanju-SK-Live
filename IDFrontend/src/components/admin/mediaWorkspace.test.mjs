import test from 'node:test';
import assert from 'node:assert/strict';
import { mediaQuery, safeMediaUrls, mediaMetadataPatch } from './mediaWorkspace.mjs';

test('filters trim inputs and preserve unfiled, image, and video filters', () => {
  assert.deepEqual(mediaQuery({ q: ' fern ', folder: ' / ', tag: ' ', type: 'video' }, 2),
    { q: 'fern', folder: '/', type: 'video', page: 2 });
  assert.deepEqual(mediaQuery({}, -3), { type: 'all', page: 1 });
});

test('preview is separate from the original and versioned images only', () => {
  const original = 'https://res.cloudinary.com/sk/image/upload/v123/library/art.png';
  assert.deepEqual(safeMediaUrls(original, 'image'), {
    original, preview: 'https://res.cloudinary.com/sk/image/upload/c_limit,w_480,h_360,q_auto,f_auto/v123/library/art.png',
  });
  assert.equal(safeMediaUrls(original.replace('/v123', '/w_30'), 'image').preview, undefined);
  assert.equal(safeMediaUrls(original, 'video').preview, undefined);
  for (const suspect of [original.replace('res.cloudinary.com', 'res.cloudinary.com.evil.example'),
    original.replace('/upload/', '/authenticated/'), original + '?signature=secret', 'javascript:alert(1)']) {
    assert.deepEqual(safeMediaUrls(suspect, 'image'), {});
  }
});

test('metadata saves contain only mutable fields with their expected revision', () => {
  assert.deepEqual(mediaMetadataPatch({ originalUrl: 'locked', metadataRevision: 7 },
    { name: ' Fern ', folder: ' ', tags: ' paper, green, ,' }),
  { expectedRevision: 7, name: 'Fern', folder: '', tags: ['paper', 'green'] });
});

test('shared audio filters separately and is never rewritten as an image preview', () => {
  assert.deepEqual(mediaQuery({ type: 'audio' }, 3), { type: 'audio', page: 3 });
  const song='https://res.cloudinary.com/example/video/upload/v22/music/track.mp3';
  assert.deepEqual(safeMediaUrls(song, 'audio'), { original: song });
});
