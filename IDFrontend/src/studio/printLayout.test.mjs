import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_BOXES, MAX_PAGES, addPage, boundsOf, clampBox, defaultLayout, initialLayout, initialPages, moveLayer, nextTextKey,
  pasteBoxes, pickBoxes, removePage, resizeBox, snapAngle, snapMove,
} from './printLayout.mjs';

const FIELDS = [['brideName', 'Bride'], ['groomName', 'Groom'], ['venue', 'Venue'], ['message', 'Other', 'long']];

test('starting layout stacks short wording and puts long wording at the bottom', () => {
  const layout = defaultLayout(FIELDS, { font: 'Cinzel', color: '#202020' });
  assert.deepEqual(layout.map((b) => b.k), ['brideName', 'groomName', 'venue', 'message']);
  assert.ok(layout[0].y < layout[1].y && layout[1].y < layout[2].y && layout[2].y < layout[3].y);
  assert.equal(layout[0].bold, true);
  assert.ok(layout[0].size > layout[1].size);
  assert.equal(layout[3].font, 'Cinzel');
  assert.equal(defaultLayout(FIELDS, { aspect: 2.2 })[0].size, 3.5);
});

test('a saved layout is kept, cleaned and de-duplicated', () => {
  const saved = [{ k: 'venue', x: 500, y: 10, w: 1, size: 99, rot: 10, align: 'x' }, { k: 'venue', x: 1 }, null];
  const layout = initialLayout(saved, FIELDS, {});
  assert.equal(layout.length, 1);
  assert.deepEqual([layout[0].x, layout[0].w, layout[0].size, layout[0].align], [150, 5, 40, 'center']);
  assert.equal(initialLayout([], FIELDS, {}).length, 4);
  assert.equal(clampBox({ k: 'a', x: 'nope' }).x, 50);
});

test('new text keys, rotation snapping and layers', () => {
  const layout = defaultLayout(FIELDS);
  assert.equal(nextTextKey(layout, {}), 'text1');
  assert.equal(nextTextKey([...layout, { k: 'text1' }], { text2: 'x' }), 'text3');
  assert.equal(snapAngle(88), 90);
  assert.equal(snapAngle(70), 70);
  assert.equal(snapAngle(-178), 180);
  const order = (l) => l.map((b) => b.k).join();
  assert.equal(order(moveLayer(layout, 'brideName', 'up')), 'groomName,brideName,venue,message');
  assert.equal(order(moveLayer(layout, 'brideName', 'top')), 'groomName,venue,message,brideName');
  assert.equal(order(moveLayer(layout, 'message', 'down')), 'brideName,groomName,message,venue');
  assert.equal(order(moveLayer(layout, ['brideName', 'groomName'], 'up')), 'venue,brideName,groomName,message');
  assert.equal(moveLayer(layout, 'brideName', 'down'), layout);
  assert.equal(moveLayer(layout, 'message', 'up'), layout);
});

test('copies get new keys, keep their wording and stop at the limit', () => {
  const layout = [...defaultLayout(FIELDS), clampBox({ k: 'item1', t: 'shape', s: 'star', h: 20, lock: true })];
  const out = pasteBoxes(layout, { venue: 'Hall' }, pickBoxes(layout, { venue: 'Hall' }, ['venue', 'item1']));
  assert.deepEqual(out.keys, ['text1', 'item2']);
  assert.equal(out.fields.text1, 'Hall');
  assert.equal(out.layout.at(-2).x, 53);
  assert.equal(out.layout.at(-1).lock, undefined);
  const full = Array.from({ length: MAX_BOXES }, (_, i) => ({ k: 'k' + i, x: 50, y: 50 }));
  assert.equal(pasteBoxes(full, {}, pickBoxes(full, {}, ['k0'])), null);
});

test('moving snaps to the page and to other boxes', () => {
  const page = { w: 200, h: 400 }, box = { l: 53, r: 153, t: 100, b: 120 };
  assert.deepEqual(snapMove(box, [], page), { dx: -3, dy: 0, v: 100, h: null });
  const s = snapMove(box, [{ l: 0, r: 20, t: 123, b: 140 }], page);
  assert.deepEqual([s.dy, s.h], [3, 123]);
  const turned = boundsOf({ cx: 0, cy: 0, w: 10, h: 20, rot: 90 });
  assert.deepEqual([turned.l, turned.b].map(Math.round), [-10, 5]);
});

test('resizing keeps the opposite side still, also when rotated', () => {
  const page = { w: 100, h: 200 };
  const shape = clampBox({ k: 's', t: 'shape', x: 50, y: 50, w: 20, h: 10 });
  // Right side from 60 to 70: left side stays at 40.
  assert.deepEqual(resizeBox(shape, 'e', { px: 70, py: 100, h: 10, page }), { w: 30, x: 55, y: 50 });
  assert.deepEqual(resizeBox(shape, 'n', { px: 50, py: 85, h: 10, page }), { h: 20, w: 20, x: 50, y: 47.5 });
  // Corner doubles both; top-left stays at (40, 95).
  assert.deepEqual(resizeBox(shape, 'se', { px: 80, py: 115, h: 10, page }), { h: 20, w: 40, x: 60, y: 52.5 });
  const text = clampBox({ k: 't', x: 50, y: 50, w: 20, size: 5 });
  assert.equal(resizeBox(text, 'se', { px: 80, py: 115, h: 10, page }).size, 10);
  assert.equal(resizeBox(text, 'se', { px: -500, py: -500, h: 10, page }).w, 5);
  // Turned 90 degrees, the "right" side points down.
  assert.deepEqual(resizeBox({ ...shape, rot: 90 }, 'e', { px: 50, py: 120, h: 10, page }), { w: 30, x: 50, y: 52.5 });
});

test('pages are added, copied with their boxes and removed', () => {
  const doc = { fields: { venue: 'Hall' }, pages: initialPages(null), layout: [clampBox({ k: 'venue' })] };
  assert.deepEqual(doc.pages, [{ img: 0, bg: '' }]);
  assert.equal(initialPages({ imageIndex: 9 }, 3)[0].img, 2);
  const copied = addPage(doc, 0, true);
  assert.deepEqual(copied.layout.map((b) => [b.k, b.p]), [['venue', 0], ['text1', 1]]);
  // Empty wording is not copied; locks and decoration are.
  const deco = clampBox({ k: 'deco1', t: 'shape', s: 'star', lock: true });
  const styled = addPage({ ...doc, layout: [deco, clampBox({ k: 'message' }), ...doc.layout] }, 0, true).layout.filter((b) => b.p === 1);
  assert.deepEqual(styled.map((b) => [b.k, b.lock]), [['deco2', true], ['text1', undefined]]);
  const between = addPage(copied, 0);
  assert.deepEqual(between.layout.map((b) => b.p), [0, 2]);
  const removed = removePage(between, 2);
  assert.deepEqual(removed.fields, { venue: 'Hall' });
  assert.equal(removePage(removePage(removed, 1), 0).pages.length, 1);
  let many = doc;
  while (many.pages.length < MAX_PAGES) many = addPage(many, 0);
  assert.equal(addPage(many, 0), null);
});
