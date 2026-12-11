import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyEditsLocally, clearDraft, customerFieldsOf, estimatePrice, mergeEdits, minimumQuantity, needsDevanagariFont,
  newAttemptId, readDraft, readGuestToken, rememberOrder, trackingPath, validateFields, writeDraft, writeGuestToken, cleanText,
} from './customerModel.mjs';

const doc = () => ({
  unit: 'in', width: 5, height: 7, bleed: 0.125,
  pages: [
    { id: 'p1', name: 'Front', layers: [
      { id: 'names', type: 'text', text: 'Bride & Groom', x: 0.5, y: 3, w: 4, h: 1, fontFamily: 'Playfair Display', fontSize: 28, customer: { editable: true, fields: ['text', 'fontFamily'], fonts: ['Playfair Display', 'Noto Sans Devanagari'], required: true, maxLength: 20, label: 'Couple' } },
      { id: 'date', type: 'text', text: '12 May', x: 0.5, y: 1, w: 4, h: 1, customer: { editable: true, fields: ['text'] } },
      { id: 'frame', type: 'shape', shape: 'rect', x: 0, y: 0, w: 5, h: 7 },
    ] },
    { id: 'p2', name: 'Back', layers: [
      { id: 'g', type: 'group', x: 0, y: 0, w: 1, h: 1, children: [
        { id: 'photo', type: 'image', assetUuid: 'a', x: 0, y: 0, w: 1, h: 1, customer: { editable: true, fields: ['image'], label: 'Your photo' } },
      ] },
    ] },
  ],
});

test('customer fields come in page and reading order, including grouped layers', () => {
  const fields = customerFieldsOf(doc());
  assert.deepEqual(fields.map(f => f.layerId), ['date', 'names', 'photo']);
  assert.equal(fields[2].pageIndex, 1);
  assert.equal(fields[2].label, 'Your photo');
  assert.equal(fields[0].label, 'Text');
});

test('local edits apply only permitted fields; validation mirrors the server', () => {
  const edited = applyEditsLocally(doc(), { names: { text: 'आशा & रवि', fill: '#ff0000' }, frame: { fill: '#000000' }, photo: { image: 'b' } });
  const names = edited.pages[0].layers[0];
  assert.equal(names.text, 'आशा & रवि');
  assert.equal(names.script, 'devanagari');
  assert.equal(names.fill, undefined, 'fill is not a permitted field');
  assert.equal(edited.pages[0].layers[2].fill, undefined, 'locked layer untouched');
  assert.equal(edited.pages[1].layers[0].children[0].assetUuid, 'b');
  assert.deepEqual(validateFields(applyEditsLocally(doc(), { names: { text: '  ' } })), { names: 'Please fill in Couple.' });
  assert.deepEqual(validateFields(applyEditsLocally(doc(), { names: { text: 'x'.repeat(21) } })), { names: 'Use at most 20 characters.' });
  assert.deepEqual(validateFields(doc()), {});
  assert.deepEqual(mergeEdits({ names: { text: 'a' } }, 'names', { fontFamily: 'X' }), { names: { text: 'a', fontFamily: 'X' } });
  assert.equal(cleanText('a\u0007b\nc', 3), 'ab\n');
});

test('Devanagari font hint and price estimate', () => {
  const fonts = [{ family: 'Playfair Display', script: 'latin' }, { family: 'Mukta', script: 'devanagari' }];
  assert.equal(needsDevanagariFont('शुभ', 'Playfair Display', fonts), true);
  assert.equal(needsDevanagariFont('शुभ', 'Mukta', fonts), false);
  assert.equal(needsDevanagariFont('Hello', 'Playfair Display', fonts), false);
  const product = { price: 20, quantityPricing: [{ minQty: 50, maxQty: 99, price: 15 }, { minQty: 100, price: 12 }] };
  assert.deepEqual(estimatePrice(product, 50), { unit: 15, totalPaise: 75000 });
  assert.deepEqual(estimatePrice(product, 150), { unit: 12, totalPaise: 180000 });
  assert.equal(estimatePrice(product, 10), null, 'unmatched quantity needs a quote, never another tier');
  assert.deepEqual(estimatePrice({ price: 9.5 }, 2), { unit: 9.5, totalPaise: 1900 });
  assert.equal(estimatePrice({}, 1), null);
  assert.equal(minimumQuantity(product), 50);
  assert.equal(minimumQuantity({}), 1);
});

test('browser state: guest token, drafts, orders and tracking links', () => {
  const map = new Map();
  const store = { getItem: k => map.get(k) ?? null, setItem: (k, v) => map.set(k, String(v)), removeItem: k => map.delete(k) };
  assert.equal(readGuestToken(store), null);
  writeGuestToken('short', store);
  assert.equal(readGuestToken(store), null, 'malformed token ignored');
  writeGuestToken('A'.repeat(43), store);
  assert.equal(readGuestToken(store), 'A'.repeat(43));
  const attemptId = newAttemptId();
  assert.match(attemptId, /^web-[0-9a-f]{36}$/);
  assert.notEqual(newAttemptId(), attemptId);
  writeDraft('p', { designUuid: 'd', attemptId }, store);
  assert.deepEqual(readDraft('p', store), { designUuid: 'd', attemptId });
  map.set('sk-personalise:q', '{broken');
  assert.equal(readDraft('q', store), null);
  clearDraft('p', store);
  assert.equal(readDraft('p', store), null);
  for (let i = 0; i < 12; i++) rememberOrder({ orderNumber: 'SK-' + i }, store);
  assert.equal(JSON.parse(map.get('sk-recent-orders')).length, 10);
  assert.equal(trackingPath('a'.repeat(24), 'b'.repeat(64)), '/track-order#' + 'a'.repeat(24) + '.' + 'b'.repeat(64));
  assert.equal(trackingPath('x', 'y'), '/track-order');
});
