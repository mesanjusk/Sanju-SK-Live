import test from 'node:test';
import assert from 'node:assert/strict';
import { clampBox, defaultLayout, initialLayout, nextTextKey, snapPoint, snapAngle, moveLayer, duplicateBox, MAX_BOXES } from './printLayout.mjs';

const FIELDS = [['brideName', 'Bride'], ['groomName', 'Groom'], ['venue', 'Venue'], ['message', 'Other', 'long']];

test('starting layout stacks short wording and puts long wording at the bottom', () => {
  const layout = defaultLayout(FIELDS, { font: 'Cinzel', color: '#202020' });
  assert.deepEqual(layout.map((b) => b.k), ['brideName', 'groomName', 'venue', 'message']);
  assert.ok(layout[0].y < layout[1].y && layout[1].y < layout[2].y && layout[2].y < layout[3].y);
  assert.equal(layout[0].bold, true);
  assert.ok(layout[0].size > layout[1].size);
  assert.equal(layout[3].font, 'Cinzel');
});

test('a saved layout is kept, cleaned and de-duplicated', () => {
  const saved = [{ k: 'venue', x: 500, y: 10, w: 1, size: 99, rot: 10, align: 'x' }, { k: 'venue', x: 1 }, null];
  const layout = initialLayout(saved, FIELDS, {});
  assert.equal(layout.length, 1);
  assert.deepEqual([layout[0].x, layout[0].w, layout[0].size, layout[0].align], [150, 5, 40, 'center']);
  assert.equal(initialLayout([], FIELDS, {}).length, 4);
  assert.equal(clampBox({ k: 'a', x: 'nope' }).x, 50);
});

test('new text keys, snapping, layers and duplicates', () => {
  const layout = defaultLayout(FIELDS);
  assert.equal(nextTextKey(layout, {}), 'text1');
  assert.equal(nextTextKey([...layout, { k: 'text1' }], { text2: 'x' }), 'text3');
  assert.deepEqual(snapPoint(50.8, 30), { x: 50, y: 30, guides: { v: true, h: false } });
  assert.equal(snapAngle(88), 90);
  assert.equal(snapAngle(70), 70);
  assert.equal(snapAngle(-178), 180);
  assert.deepEqual(moveLayer(layout, 'brideName', 1).map((b) => b.k).slice(0, 2), ['groomName', 'brideName']);
  assert.equal(moveLayer(layout, 'brideName', -1), layout);
  const dup = duplicateBox(layout, { venue: 'Hall' }, 'venue');
  assert.equal(dup.key, 'text1');
  assert.equal(dup.fields.text1, 'Hall');
  assert.equal(dup.layout.at(-1).x, 53);
  const full = Array.from({ length: MAX_BOXES }, (_, i) => ({ k: 'k' + i, x: 50, y: 50 }));
  assert.equal(duplicateBox(full, {}, 'k0'), null);
});
