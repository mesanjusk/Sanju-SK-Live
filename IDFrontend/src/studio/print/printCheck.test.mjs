import assert from 'node:assert/strict';
import test from 'node:test';
import { checkPrint, needs, sizeMm } from './printCheck.mjs';

const text = (k, extra = {}) => ({ k, x: 50, y: 50, w: 80, size: 5, font: 'Mukta', ...extra });
const doc = (layout, fields = {}, extra = {}) => ({ layout, fields, language: 'mr', pages: [{ img: 0, bg: '' }], ...extra });
const middle = { l: 10, t: 40, r: 90, b: 60 };
const codes = (r) => r.items.map((i) => i.code);

test('sizes are read in the ordered unit; a wedding card has none', () => {
  assert.deepEqual(sizeMm({ width: 6, height: 3, sizeUnit: 'ft' }), { w: 1828.8, h: 914.4 });
  assert.deepEqual(sizeMm({ width: 3.5, height: 2, sizeUnit: 'in' }), { w: 88.9, h: 50.8 });
  assert.equal(sizeMm({ qty: 300 }), null);
  assert.deepEqual(sizeMm({ qty: 300 }, { w: 127, h: 178 }), { w: 127, h: 178 });
  assert.equal(needs({ w: 1828, h: 914 }).dpi, 72);
});

test('a design without a confirmed size is never clear', () => {
  const r = checkPrint({ doc: doc([text('a')], { a: 'शुभ विवाह' }), rects: { a: middle } });
  assert.deepEqual(codes(r), ['size']); assert.equal(r.clear, false);
  assert.equal(checkPrint({ doc: doc([text('a')], { a: 'शुभ विवाह' }), rects: { a: middle }, size: { w: 127, h: 169.3 } }).clear, true);
});

test('text off the page, near the edge, too wide or too small is found', () => {
  const size = { w: 127, h: 169.3 }, one = (rect, box = {}) => codes(checkPrint({ doc: doc([text('a', box)], { a: 'Rahul weds Priya' }), rects: { a: rect }, size }));
  assert.deepEqual(one({ ...middle, r: 104 }), ['overflow']);
  assert.deepEqual(one({ ...middle, l: 2 }), ['margin']);
  assert.deepEqual(one({ ...middle, wide: true }), ['wide']);
  assert.deepEqual(one(middle, { size: 1 }), ['small']);
});

test('photo quality, bleed and QR size depend on the printed size', () => {
  const size = { w: 127, h: 169.3 }, photo = (w, rect) => codes(checkPrint({ doc: doc([{ k: 'p', t: 'image', asset: 'x', w: 100, h: 60 }]), photos: { x: { width: w } }, rects: { p: rect }, size }));
  assert.deepEqual(photo(3000, { l: -3, t: -3, r: 103, b: 50 }), []);
  assert.deepEqual(photo(3000, { l: 0, t: 20, r: 100, b: 50 }), ['bleed']);
  assert.deepEqual(photo(600, { l: -3, t: -3, r: 103, b: 50 }), ['photo_quality']);
  assert.deepEqual(codes(checkPrint({ doc: doc([{ k: 'q', t: 'qr', w: 10, h: 10 }]), rects: { q: middle }, size })), ['qr']);
});

test('Devanagari in a Latin font, broken letters and missing fonts are found', () => {
  const run = (value, extra) => codes(checkPrint({ doc: doc([text('a', { font: 'Poppins' })], { a: value }), rects: { a: middle }, size: { w: 127, h: 169.3 }, latinFonts: ['Poppins'], ...extra }));
  assert.deepEqual(run('शुभ विवाह'), ['letters']);
  assert.deepEqual(run('Rahul \uFFFD'), ['letters']);
  assert.deepEqual(run('Rahul', { fontOk: () => false }), ['font']);
});

test('empty pages, unfilled wording and a different shape are reported', () => {
  const fieldSet = [['brideName', 'Bride name'], ['rsvp', 'RSVP', '', true]];
  const r = checkPrint({ doc: doc([text('a')], { a: 'x' }, { pages: [{}, {}] }), rects: { a: middle }, size: { w: 200, h: 100 }, aspect: 0.75, fieldSet });
  assert.deepEqual(codes(r).sort(), ['empty', 'missing', 'shape']);
});
