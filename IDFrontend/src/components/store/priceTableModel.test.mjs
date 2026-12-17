import test from 'node:test';
import assert from 'node:assert/strict';
import { choicesReady, isPriceTable, pickChoice, priceTableBody, priceTableLabel, resolvedChoices, sameChoices } from './priceTableModel.mjs';

const pack = { kind: 'price_table', startingPrice: 600, pricing: { pricingType: 'price_table', mode: 'pack', sizeUnit: 'in', startingQty: 1000 } };
const flex = { kind: 'price_table', startingPrice: 12, pricing: { pricingType: 'price_table', mode: 'sqft', sizeUnit: 'ft' } };

test('labels show the cheapest price the way the list is sold', () => {
  assert.equal(isPriceTable(pack), true);
  assert.equal(isPriceTable({ pricingType: 'price_table' }), true);
  assert.equal(isPriceTable({ pricing: { pricingType: 'per_piece' } }), false);
  assert.equal(priceTableLabel(pack), 'From ₹600 / 1000 pcs');
  assert.equal(priceTableLabel(flex), '₹12 / sq ft');
  assert.equal(priceTableLabel({ ...pack, pricing: { mode: 'piece' }, startingPrice: 2.5 }), 'From ₹2.5 each');
  assert.equal(priceTableLabel({ ...pack, startingPrice: null }), 'Ask for price');
});

test('changing an earlier option clears the later ones', () => {
  const options = [{ key: 'size' }, { key: 'paper' }, { key: 'gsm' }];
  assert.deepEqual(pickChoice(options, { size: '8 X 10', paper: 'Art', gsm: '250' }, 'paper', 'Matt'), { size: '8 X 10', paper: 'Matt' });
  assert.deepEqual(pickChoice(options, { size: '8 X 10', paper: 'Art' }, 'size', ''), {});
  assert.deepEqual(resolvedChoices([{ key: 'size', value: '8 X 10' }, { key: 'gsm', value: '' }]), { size: '8 X 10' });
  assert.equal(sameChoices({ a: '1', b: '2' }, { b: '2', a: '1' }), true);
});

test('ready only when every option is answered, and the size for sq ft', () => {
  assert.equal(choicesReady(pack, { choicesComplete: true }), true);
  assert.equal(choicesReady(pack, { choicesComplete: false }), false);
  assert.equal(choicesReady(flex, { choicesComplete: true, width: 2 }), false);
  assert.equal(choicesReady(flex, { choicesComplete: true, width: 2, height: 3 }), true);
  assert.deepEqual(priceTableBody(flex, { choices: { m: 'Star' }, width: '2', height: '3' }), { choices: { m: 'Star' }, width: 2, height: 3, sizeUnit: 'ft' });
  assert.deepEqual(priceTableBody(pack, { choices: { size: '8 X 10' }, width: 9 }), { choices: { size: '8 X 10' } });
});
