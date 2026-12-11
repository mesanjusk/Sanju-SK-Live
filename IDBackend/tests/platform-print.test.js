import test from 'node:test';
import assert from 'node:assert/strict';
import { EXPORT_FORMATS, convert, effectiveDpi, outputPixels, renderStrategy, resolutionCheck } from '../platform/printMath.js';
import { autoGrid, cropMarks, duplexBack, packMixed, resolveSheet, sequence } from '../platform/imposition.js';

const close = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, a + ' ≈ ' + b);

test('exact output pixels include bleed on every side', () => {
  // 3.5 x 2 in business card, 0.125 in bleed, 300 DPI -> 3.75 x 2.25 in.
  const out = outputPixels({ width: 3.5, height: 2, unit: 'in', bleed: 0.125, dpi: 300 });
  assert.deepEqual([out.px, out.py], [1125, 675]);
  const a4 = outputPixels({ width: 210, height: 297, unit: 'mm', dpi: 300 });
  assert.deepEqual([a4.px, a4.py], [2480, 3508]);
  for (const dpi of [72, 100, 150, 300, 600, 864]) assert.ok(outputPixels({ width: 1, height: 1, unit: 'in', dpi }).px === dpi);
  assert.throws(() => outputPixels({ width: 1, height: 1, unit: 'in', dpi: 5000 }), /DPI/);
  close(convert(1, 'in', 'mm'), 25.4);
  close(convert(10, 'cm', 'mm'), 100);
});

test('effective resolution is honest about source detail', () => {
  // 1500 px image filling a 5 in wide box -> 300 DPI.
  assert.equal(effectiveDpi({ sourcePx: 1500, sourcePy: 2100, boxWidthIn: 5, boxHeightIn: 7 }), 300);
  // Fill is limited by the tighter axis.
  assert.equal(effectiveDpi({ sourcePx: 1500, sourcePy: 1000, boxWidthIn: 5, boxHeightIn: 5, mode: 'fill' }), 200);
  assert.equal(effectiveDpi({ sourcePx: 1500, sourcePy: 1000, boxWidthIn: 5, boxHeightIn: 5, mode: 'fit' }), 300);
  assert.equal(resolutionCheck({ effective: 320, target: 300 }).status, 'ok');
  const warn = resolutionCheck({ effective: 200, target: 300 });
  assert.equal(warn.status, 'warning');
  assert.match(warn.message, /will not add detail/);
  assert.equal(resolutionCheck({ effective: 90, target: 300 }).status, 'low');
});

test('large exports are routed to tiles instead of exhausting memory', () => {
  assert.equal(renderStrategy(outputPixels({ width: 5, height: 7, unit: 'in', dpi: 300 })).where, 'browser');
  // 10 x 20 ft hoarding at 100 DPI = 12000 x 24000 px.
  const big = renderStrategy(outputPixels({ width: 120, height: 240, unit: 'in', dpi: 100 }));
  assert.equal(big.where, 'tiled');
  assert.equal(big.tiles, 8);
});

test('CMYK and PDF/X are not offered without a real colour pipeline', () => {
  assert.equal(EXPORT_FORMATS['pdf-cmyk'].available, false);
  assert.equal(EXPORT_FORMATS['pdf-x'].available, false);
  assert.equal(EXPORT_FORMATS.pdf.colour, 'RGB');
});

test('auto grid picks the best orientation and rotation without scaling', () => {
  // 90 x 54 mm visiting cards (+2 mm bleed) on SRA3.
  const plan = autoGrid({ sheet: { preset: 'SRA3' }, item: { w: 90, h: 54, bleed: 2 }, quantity: 1000, margin: 5, gapX: 2, gapY: 2 });
  assert.ok(plan.perSheet >= 20, 'fits at least 20 per sheet, got ' + plan.perSheet);
  assert.equal(plan.sheets, Math.ceil(1000 / plan.perSheet));
  for (const p of plan.placements) {
    const [tw, th] = plan.rotated ? [54, 90] : [90, 54];
    close(p.trim.w, tw); close(p.trim.h, th); // never resized
    assert.ok(p.x >= 5 - 1e-9 && p.y >= 5 - 1e-9);
    assert.ok(p.x + p.w <= plan.sheet.w - 5 + 1e-9 && p.y + p.h <= plan.sheet.h - 5 + 1e-9);
  }
  assert.ok(plan.utilization > 60 && plan.utilization <= 100);
});

test('artwork larger than the sheet is refused, not shrunk', () => {
  assert.throws(() => autoGrid({ sheet: { preset: 'A4' }, item: { w: 400, h: 400 } }), /larger than the printable area/);
  assert.throws(() => autoGrid({ sheet: { preset: 'A4' }, item: { w: 50, h: 50 }, margin: 1 }), /Crop marks need/);
});

test('mixed sizes pack onto as many sheets as needed without overlap', () => {
  const result = packMixed({ sheet: { preset: '13x19' }, items: [
    { id: 'label', w: 50, h: 30, quantity: 40 },
    { id: 'card', w: 90, h: 54, quantity: 12, bleed: 2 },
    { id: 'poster', w: 200, h: 300, quantity: 1 },
  ], margin: 5, gap: 3 });
  const total = result.sheets.reduce((n, s) => n + s.placements.length, 0);
  assert.equal(total, 53);
  for (const s of result.sheets) {
    for (let i = 0; i < s.placements.length; i++) {
      const a = s.placements[i];
      assert.ok(a.x + a.w <= result.sheet.w - 5 + 1e-9 && a.y + a.h <= result.sheet.h - 5 + 1e-9, 'inside margins');
      for (let j = i + 1; j < s.placements.length; j++) {
        const b = s.placements[j];
        const overlap = a.x < b.x + b.w - 1e-9 && b.x < a.x + a.w - 1e-9 && a.y < b.y + b.h - 1e-9 && b.y < a.y + a.h - 1e-9;
        assert.ok(!overlap, 'no overlap');
      }
    }
  }
  assert.throws(() => packMixed({ sheet: { preset: 'A4' }, items: [{ id: 'x', w: 500, h: 500, quantity: 1 }] }), /larger than the sheet/);
});

test('duplex backs mirror on the correct axis for long and short edge', () => {
  const sheet = resolveSheet({ preset: 'A4', orientation: 'portrait' }); // 210 x 297
  const front = [{ x: 10, y: 20, w: 50, h: 30, trim: { x: 10, y: 20, w: 50, h: 30 } }];
  const longEdge = duplexBack(front, sheet, 'long');
  close(longEdge[0].x, 210 - 10 - 50); close(longEdge[0].y, 20);
  const shortEdge = duplexBack(front, sheet, 'short');
  close(shortEdge[0].y, 297 - 20 - 30); close(shortEdge[0].x, 10);
  assert.equal(shortEdge[0].rotation180, true);
});

test('crop marks stay outside the trim box', () => {
  const marks = cropMarks({ x: 10, y: 10, w: 50, h: 30 }, { offset: 2, length: 3 });
  assert.equal(marks.length, 8);
  for (const [x1, y1, x2, y2] of marks) {
    const inside = (x, y) => x > 10 && x < 60 && y > 10 && y < 40;
    assert.ok(!inside(x1, y1) && !inside(x2, y2));
  }
});

test('sequential numbering pads and sanitises', () => {
  assert.deepEqual(sequence({ start: 98, count: 3, pad: 4, prefix: 'No. ' }), ['No. 0098', 'No. 0099', 'No. 0100']);
  assert.deepEqual(sequence({ start: 1, count: 1, prefix: '<b>' }), ['b1']);
  assert.throws(() => sequence({ start: 1, count: 0 }), /range/);
});
