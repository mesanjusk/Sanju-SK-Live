import test from 'node:test';
import assert from 'node:assert/strict';
import { STYLES, applyStyle } from './styles.mjs';
import { SHAPES, shapeBox } from './shapes.mjs';
import { FONTS } from '../fonts.mjs';
import { MAX_BOXES, clampBox, defaultLayout } from '../printLayout.mjs';

const FIELDS = [['mainText', 'Main'], ['subText', 'Second'], ['message', 'Other', 'long']];
const doc = (extra = []) => ({ fields: { mainText: 'Asha' }, language: 'en', pages: [{ img: 0, bg: '' }], layout: [...defaultLayout(FIELDS), ...extra] });

test('every style uses known fonts and shapes', () => {
  const known = new Set(FONTS.map((f) => f.family));
  for (const s of STYLES) {
    for (const f of [...s.fonts, ...s.hindi]) assert.ok(known.has(f), s.id + ' ' + f);
    for (const d of s.deco) assert.ok(SHAPES[d.s], s.id + ' ' + d.s);
  }
  for (const name of Object.keys(SHAPES)) {
    assert.match(name, /^[a-z][a-z0-9]{0,19}$/);
    assert.doesNotMatch(SHAPES[name].d, /NaN|undefined/);
    assert.equal(shapeBox(name).t, 'shape');
  }
});

test('changing style replaces decoration but keeps wording and added items', () => {
  const start = doc([clampBox({ k: 'item1', t: 'image', asset: 'a' }), clampBox({ k: 'text1', x: 12 }), clampBox({ k: 'deco1', t: 'shape', s: 'star', p: 1 })]);
  const options = { fieldSet: FIELDS, aspect: 0.75, hasPhoto: false };
  let next = start;
  for (const style of STYLES) next = applyStyle(next, style, options);
  const last = STYLES.at(-1);
  assert.equal(next.fields, start.fields);
  assert.equal(next.pages[0].bg, last.paper);
  assert.equal(next.layout.length, start.layout.length + last.deco.length);
  assert.equal(new Set(next.layout.map((b) => b.k)).size, next.layout.length);
  assert.equal(next.layout.find((b) => b.k === 'text1').x, 12);
  assert.ok(next.layout.some((b) => b.k === 'item1'));
  assert.equal(next.layout.find((b) => b.k === 'deco1').p, 1);
});

test('over a product photo the photo stays, and the box limit holds', () => {
  const extra = Array.from({ length: MAX_BOXES - 4 }, (_, i) => clampBox({ k: 'item' + i, t: 'shape', s: 'star' }));
  const next = applyStyle(doc(extra), STYLES[0], { fieldSet: FIELDS, aspect: 0.75, hasPhoto: true });
  assert.equal(next.pages[0].bg, '');
  assert.equal(next.layout.length, MAX_BOXES);
});
