import test from 'node:test';
import assert from 'node:assert/strict';
import { designOf, downloadUrl, lineDetails, whatsappLink, wordingText } from './cartOrderModel.mjs';

test('a design opens as the studio saved it, with its wording listed page by page', () => {
  const line = { kind: 'wedding_card', images: ['a', 'b'], options: { qty: 100 }, print: {
    fields: { brideName: 'Asha', text1: 'Save the date', venue: 'Gondia' }, language: 'mr', notes: 'Gold foil', pages: [{ img: 1, bg: '' }, { img: 0, bg: '#ffffff' }],
    layout: [{ k: 'brideName', x: 50, y: 20, w: 80, size: 7, rot: 0, font: 'Mukta' }, { k: 's1', t: 'shape', s: 'heart', x: 50, y: 50, w: 10, h: 10, rot: 0 }, { k: 'text1', x: 50, y: 60, w: 50, size: 4, rot: 0, p: 1 }] } };
  const design = designOf(line);
  assert.equal(design.doc.pages.length, 2);
  assert.equal(design.doc.layout.length, 3);
  assert.deepEqual(design.wording.map((w) => [w.label, w.text, w.page]), [['Bride name', 'Asha', 1], ['Text', 'Save the date', 2], ['Venue', 'Gondia', 0]]);
  assert.equal(design.language, 'Marathi');
  assert.equal(wordingText(design), 'Asha\n\nSave the date\n\nGondia');
});

test('older wording without a layout is still shown, and no design is no design', () => {
  const design = designOf({ kind: '', images: [], options: {}, print: { fields: { mainText: 'Star Printers' } } });
  assert.equal(design.wording[0].text, 'Star Printers');
  assert.ok(design.doc.layout.length > 0);
  assert.equal(designOf({ images: [], print: null }), null);
});

test('details, photo downloads and customer link', () => {
  assert.equal(lineDetails({ options: { qty: 2, width: 6, height: 3, sizeUnit: 'ft' }, addons: ['Eyelets'] }), 'Quantity 2 · 6 x 3 ft · Eyelets');
  assert.equal(downloadUrl('https://res.cloudinary.com/x/image/upload/v1/a.png'), 'https://res.cloudinary.com/x/image/upload/fl_attachment/v1/a.png');
  assert.match(whatsappLink({ orderNumber: 'SK-1', customer: { name: 'Asha', mobile: '9876543210' } }), /^https:\/\/wa\.me\/919876543210\?text=Hello%20Asha%2C/);
  assert.equal(whatsappLink({ orderNumber: 'SK-1', customer: null }), '');
});
