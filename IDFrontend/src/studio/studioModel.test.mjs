import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PX_PER_IN, cleanCustomerPolicy, createHistory, defaultCustomerPolicy, exportSize, imageSpec, layerToSpec,
  newDesign, pageGeometry, shapeSpec, snapCentre, specToLayer, textSpec, toPx,
} from './studioModel.mjs';
import { fontForText, googleFontsHref } from './fonts.mjs';

const card = () => newDesign({ unit: 'in', width: 5, height: 7, bleed: 0.125 });

test('page geometry includes bleed and safe area', () => {
  const g = pageGeometry(card());
  assert.equal(g.width, (5 + 0.25) * PX_PER_IN);
  assert.equal(g.trim.x, 0.125 * PX_PER_IN);
  assert.ok(g.safe.w < g.trim.w);
  assert.equal(toPx(25.4, 'mm'), PX_PER_IN);
});

test('layers survive a save -> load -> save round trip in every unit', () => {
  for (const unit of ['in', 'mm', 'cm']) {
    const design = newDesign({ unit, width: unit === 'in' ? 5 : 148, height: unit === 'in' ? 7 : 210, bleed: unit === 'in' ? 0.125 : 3 });
    const layers = [
      { id: 'a', type: 'text', x: 1, y: 2, w: 3, h: 1, rotation: 15, opacity: 0.8, locked: false, visible: true, flipX: false, flipY: false, text: 'नमस्ते', fontFamily: 'Mukta', fontSize: 18, fontWeight: 'bold', fontStyle: 'normal', underline: false, fill: '#112233', align: 'center', lineHeight: 1.2, charSpacing: 50, script: 'devanagari', customer: { editable: true, fields: ['text'] } },
      { id: 'b', type: 'shape', shape: 'rect', x: 0, y: 0, w: 2, h: 2, rotation: -30, opacity: 1, locked: true, visible: true, flipX: false, flipY: false, fill: '#ffffff', stroke: '#000000', strokeWidth: 0.5, radius: 0.25 },
      { id: 'c', type: 'image', assetUuid: '1b4e28ba-2fa1-41d2-883f-0016d3cca427', x: 0.5, y: 0.5, w: 2, h: 1.5, rotation: 0, opacity: 1, locked: false, visible: true, flipX: true, flipY: false, fit: 'fill', crop: { x: 0.1, y: 0, w: 0.8, h: 1 } },
      { id: 'g', type: 'group', x: 0, y: 0, w: 4, h: 4, rotation: 0, opacity: 1, locked: false, visible: true, flipX: false, flipY: false, children: [
        { id: 'g1', type: 'shape', shape: 'ellipse', x: 1, y: 1, w: 1, h: 1, rotation: 0, opacity: 1, locked: false, visible: true, flipX: false, flipY: false, fill: '#ff0000', stroke: '#00000000', strokeWidth: 0, radius: 0 },
      ] },
    ];
    for (const layer of layers) {
      const back = specToLayer(layerToSpec(layer, design), design);
      for (const key of ['x', 'y', 'w', 'h']) assert.ok(Math.abs(back[key] - layer[key]) < 1e-3, unit + ' ' + layer.id + ' ' + key);
      assert.equal(back.type, layer.type);
      if (layer.type === 'text') {
        assert.ok(Math.abs(back.fontSize - layer.fontSize) < 0.01);
        assert.equal(back.text, layer.text);
        assert.deepEqual(back.customer, layer.customer);
      }
      if (layer.type === 'image') assert.deepEqual(back.crop, layer.crop);
      if (layer.type === 'group') assert.equal(back.children[0].shape, 'ellipse');
    }
  }
});

test('factories place new layers centred on the page', () => {
  const design = card(), g = pageGeometry(design);
  for (const spec of [textSpec(design), shapeSpec(design, 'ellipse'), imageSpec(design, { assetUuid: 'x', width: 4000, height: 1000 })]) {
    assert.equal(spec.cx, g.width / 2);
    assert.equal(spec.cy, g.height / 2);
    assert.ok(spec.w <= g.trim.w && spec.h <= g.trim.h);
  }
  const wide = imageSpec(design, { assetUuid: 'x', width: 4000, height: 1000 });
  assert.ok(Math.abs(wide.w / wide.h - 4) < 1e-9, 'image keeps its aspect ratio');
  assert.equal(textSpec(design, { text: 'शुभ विवाह' }).script, 'devanagari');
});

test('customer policies are cleaned to what the server accepts', () => {
  assert.equal(cleanCustomerPolicy({ editable: false, fields: ['text'] }), undefined);
  assert.equal(cleanCustomerPolicy({ editable: true, fields: [] }), undefined);
  assert.deepEqual(cleanCustomerPolicy({ editable: true, fields: ['text'], fonts: ['Mukta'], colors: ['#ABCDEF'], maxLength: 40.4, label: ' Names ' }), { editable: true, fields: ['text'], label: 'Names', maxLength: 40 });
  assert.deepEqual(cleanCustomerPolicy({ editable: true, fields: ['fill', 'fontSize'], colors: ['#ABCDEF', '#abcdef'], fontSize: { min: 20, max: 10 } }), { editable: true, fields: ['fill', 'fontSize'], colors: ['#abcdef'], fontSize: { min: 20, max: 20 } });
  assert.deepEqual(defaultCustomerPolicy({ type: 'image' }).fields, ['image']);
  assert.equal(defaultCustomerPolicy({ type: 'shape' }), undefined);
});

test('history undoes and redoes without growing past its limit', () => {
  const h = createHistory(3);
  h.reset('s0');
  ['s1', 's2', 's3', 's4'].forEach(s => h.push(s));
  assert.equal(h.undo(), 's3');
  assert.equal(h.undo(), 's2');
  assert.equal(h.undo(), 's1');
  assert.equal(h.undo(), null); // oldest state dropped by the limit
  assert.equal(h.redo(), 's2');
  h.push('s5');
  assert.equal(h.canRedo, false);
  assert.equal(h.push('s5'), false);
});

test('snapping pulls edges and centres onto page guides', () => {
  const g = pageGeometry(card());
  const snapped = snapCentre({ cx: g.width / 2 + 3, cy: 200, w: 50, h: 50 }, g);
  assert.equal(snapped.cx, g.width / 2);
  assert.equal(snapped.guideX, g.width / 2);
  const free = snapCentre({ cx: 150, cy: 300, w: 10, h: 10 }, g, 1);
  assert.equal(free.guideX, null);
});

test('export sizes use the physical size and chosen DPI', () => {
  assert.deepEqual(exportSize(newDesign({ unit: 'mm', width: 210, height: 297 }), 300, false), { px: 2480, py: 3508 });
  assert.deepEqual(exportSize(card(), 300), { px: 1575, py: 2175 });
});

test('fonts: Devanagari text gets a Devanagari face and a valid stylesheet URL', () => {
  assert.equal(fontForText('शुभ विवाह', 'Playfair Display'), 'Noto Sans Devanagari');
  assert.equal(fontForText('Hello', 'Playfair Display'), 'Playfair Display');
  assert.equal(googleFontsHref(['Mukta', 'Nope', 'Great Vibes']), 'https://fonts.googleapis.com/css2?family=Mukta:wght@400;700&family=Great+Vibes&display=swap');
  assert.equal(googleFontsHref(['Nope']), null);
});
