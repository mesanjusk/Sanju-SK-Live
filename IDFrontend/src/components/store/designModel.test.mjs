import test from 'node:test';
import assert from 'node:assert/strict';
import { choiceOf, chosenDesign, designName, photosOf } from './designModel.mjs';

const blue = { designUuid: 'd1', name: 'Doctor Blue', code: 'VC-012', images: ['b1', 'b2'], imageAlts: ['Front', ''] };
const red = { designUuid: 'd2', name: '', code: 'VC-013', images: ['r1'], imageAlts: [] };
const card = { title: 'Visiting Card', images: ['own', 'b1'], imageAlts: ['Paper', ''], designs: [blue, red] };

test('names, and the design in the address or the first one', () => {
  assert.deepEqual([designName(blue), designName(red), designName({})], ['Doctor Blue (VC-012)', 'VC-013', 'Design']);
  assert.equal(chosenDesign(card, 'd2'), red);
  assert.equal(chosenDesign(card, 'gone'), blue);
  assert.equal(chosenDesign({ images: ['a'] }), null);
});

test('a design shows its own photos first, then the general ones once', () => {
  assert.deepEqual(photosOf(card, blue).map((p) => p.src), ['b1', 'b2', 'own']);
  assert.deepEqual(photosOf(card, blue).map((p) => p.alt), ['Front', 'Visiting Card, Doctor Blue (VC-012)', 'Paper']);
  assert.deepEqual(photosOf({ title: 'Mug', images: ['a', 'b'] }, null).map((p) => p.src), ['a', 'b']);
  assert.deepEqual(photosOf({ title: 'Mug', images: ['a'], imagePlaceholder: true }, null), []);
});

test('the cart gets the design and photo; a general photo is not a design photo', () => {
  assert.deepEqual(choiceOf(card, blue, 1), { designUuid: 'd1', photo: 1 });
  assert.deepEqual(choiceOf(card, blue, 2), { designUuid: 'd1', photo: 0 });
  assert.deepEqual(choiceOf({ images: ['a', 'b', 'c'] }, null, 2), { photo: 2 });
  assert.deepEqual(choiceOf({ images: ['a'] }, null, 0), {});
});
