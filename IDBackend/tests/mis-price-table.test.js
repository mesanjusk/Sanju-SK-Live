// Items priced from MIS "Options & prices" (size, GSM, paper…) on sanjusk.in.
import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { buildCatalog, loadMisCatalogInputs, priceChoices, priceQuote, toPublicProduct } from '../utils/misCatalog.js';
import { createMisCatalogueRouter } from '../routes/misCatalogue.js';
import { cleanOptions, priceLine } from '../platform/shopCart.js';

const groups = [{ Item_group_uuid: 'g-print', Item_group: 'Commercial Printing', groupType: 'finished_goods' }];
const items = [
  { Item_uuid: 'i-art', Item_name: 'Art Card', Item_group: 'Commercial Printing', unit: 'Nos' },
  { Item_uuid: 'i-flex', Item_name: 'Flex', Item_group: 'Commercial Printing' },
  { Item_uuid: 'i-off', Item_name: 'Old Card', Item_group: 'Commercial Printing' },
];
const art = {
  itemUuid: 'i-art', mode: 'pack', sizeUnit: 'in', status: 'active',
  options: [{ key: 'size', name: 'Size', ask: true }, { key: 'side', name: 'Print Side', ask: true }, { key: 'color', name: 'Printing Color', ask: false }],
  rows: [
    { rowUuid: 'r1', values: { size: '8 X 10', side: 'Front Back', color: '4-Color-FB' }, qty: 1000, rate: 3300, days: 3, cost: 2100, active: true },
    { rowUuid: 'r2', values: { size: '8 X 10', side: 'Single Side', color: '4-Color' }, qty: 1000, rate: 2200, days: 3, cost: 1400, active: true },
    { rowUuid: 'r3', values: { size: '6 X 4', side: 'Single Side', color: '4-Color' }, qty: 1000, rate: 600, days: 4, cost: 350, active: true },
    { rowUuid: 'r4', values: { size: '6 X 4', side: 'Front Back', color: '4-Color-FB' }, qty: 1000, rate: 960, days: 4, active: false },
  ],
};
const flex = {
  itemUuid: 'i-flex', mode: 'sqft', sizeUnit: 'ft', status: 'active', options: [{ key: 'material', name: 'Material', ask: true }],
  rows: [{ rowUuid: 'f1', values: { material: 'Star' }, rate: 12, minSqft: 10, days: 1, cost: 7 }],
};
const off = { ...art, itemUuid: 'i-off', status: 'off' };
const rateCards = [{ rateCard_uuid: 'rc', itemUuid: 'i-art', pricingType: 'per_piece', ratePerPiece: 99 }];
const options = [{ optionUuid: 'o-box', name: 'Box', scope: 'item', itemUuids: ['i-art'], selection: 'one', status: 'active',
  choices: [{ choiceUuid: 'c-box', label: 'Gift box', priceType: 'flat', amount: 50 }] }];

const catalog = () => buildCatalog({ groups, items, rateCards, priceTables: [art, flex, off], options });
const product = (uuid) => catalog().products.find((p) => p.itemUuid === uuid);

test('an item with a price list is published from it, without cost or rows', () => {
  const c = catalog();
  const p = product('i-art');
  assert.equal(p.kind, 'price_table');
  assert.equal(c.skipped.withPriceTable, 2);
  assert.equal(product('i-off'), undefined); // switched off, and no rate card
  const pub = toPublicProduct(p);
  assert.equal(pub.startingPrice, 600);
  assert.deepEqual(pub.pricing, { pricingType: 'price_table', mode: 'pack', sizeUnit: 'in', unit: 'Nos', minQty: 1, startingQty: 1000,
    options: [{ key: 'size', name: 'Size' }, { key: 'side', name: 'Print Side' }] });
  const json = JSON.stringify(pub);
  for (const secret of ['2100', '1400', '350', 'cost', 'rows', '"rate"']) assert.ok(!json.includes(secret), secret);
});

test('choices narrow in asking order, then the price list gives the amount', () => {
  const p = product('i-art');
  let c = priceChoices(p, {});
  assert.deepEqual(c.options.map((o) => [o.name, o.values]), [['Size', ['8 X 10', '6 X 4']], ['Print Side', []]]);
  c = priceChoices(p, { size: '6x4' });
  // Only one side is sold for 6 x 4 (the Front Back row is switched off), so it is picked.
  assert.deepEqual(c.options.map((o) => o.value), ['6 X 4', 'Single Side']);
  assert.equal(c.complete, true);

  const q = priceQuote(p, { qty: 1500, choices: { size: '8 X 10', side: 'Front Back', color: 'junk', $where: 'x' }, addons: { 'o-box': ['c-box'] } }, { secret: 's' });
  assert.equal(q.lines[0].total, 4950);
  assert.equal(q.lines[0].rate, 3.3);
  assert.equal(q.total, 5000);
  assert.equal(q.inputs.summary, '8 X 10 in · Front Back · 4-Color-FB');
  assert.deepEqual(q.inputs.choices, { size: '8 X 10', side: 'Front Back' });
  assert.equal(q.inputs.dispatchDays, 3);
  assert.ok(q.quoteToken);
  assert.match(priceQuote(p, { qty: 100, choices: { size: '8 X 10' } }).error, /Choose Print Side/);
  assert.match(priceQuote(p, { qty: 100, choices: { size: '9 X 9', side: 'Front Back' } }).error, /not in our price list/);
  assert.match(priceChoices(catalog().products.find((x) => x.kind !== 'price_table') || { kind: 'x' }, {}).error, /no options/);
});

test('square-foot price lists need a size and keep the minimum', () => {
  const p = product('i-flex');
  assert.match(priceQuote(p, { qty: 1, choices: { material: 'Star' } }).error, /width and height in feet/);
  const q = priceQuote(p, { qty: 2, width: 2, height: 3, choices: { material: 'Star' } });
  assert.equal(q.total, 240); // 6 sq ft billed as the 10 sq ft minimum × ₹12 × 2
  assert.equal(q.inputs.summary, 'Star');
});

test('cart keeps only the price list keys and shows the picks on the line', () => {
  const p = product('i-art');
  const opts = cleanOptions(p, { qty: 1500, choices: { size: ' 8 X 10 ', side: 'Front Back', color: 'x', evil: 'y' } });
  assert.deepEqual(opts, { qty: 1500, choices: { size: '8 X 10', side: 'Front Back' } });
  const line = priceLine(p, opts, (prod, body) => priceQuote(prod, body));
  assert.equal(line.total, 4950);
  assert.deepEqual(line.addons, ['8 X 10 in · Front Back · 4-Color-FB']);
  assert.throws(() => cleanOptions(product('i-flex'), { qty: 1, choices: { material: 'Star' } }), /width and height/);
  assert.deepEqual(cleanOptions(product('i-flex'), { qty: 1, width: 2, height: 3, sizeUnit: 'mm', choices: { material: 'Star' } }),
    { qty: 1, choices: { material: 'Star' }, width: 2, height: 3, sizeUnit: 'ft' });
});

test('MIS price tables are read without our cost', async () => {
  const calls = [];
  const mis = { find: async (name, filter, projection) => { calls.push({ name, filter, projection }); return []; }, findOne: async () => null };
  await loadMisCatalogInputs(mis);
  const t = calls.find((c) => c.name === 'item_price_tables');
  assert.deepEqual(t.filter, { status: 'active' });
  assert.ok(!Object.keys(t.projection).some((k) => /cost/i.test(k)));
  assert.equal(t.projection['rows.rate'], 1);
});

test('price-choices route answers from the cached catalogue', async () => {
  const fake = { find: async (name) => ({ itemgroups: groups, items, ratecards: rateCards, item_price_tables: [art], item_options: [] })[name] || [], findOne: async () => null };
  const app = express();
  app.use('/api/mis-catalogue', createMisCatalogueRouter({ env: { MIS_CATALOGUE_ENABLED: '1', MIS_DATABASE_URI: 'mongodb://x' }, connect: async () => fake }));
  const server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}/api/mis-catalogue`;
  try {
    const uuid = product('i-art').productUuid;
    const res = await fetch(`${base}/price-choices`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ productUuid: uuid, choices: { size: '8 X 10' } }) });
    assert.equal(res.status, 200);
    const { result } = await res.json();
    assert.deepEqual(result.options[1].values, ['Front Back', 'Single Side']);
    assert.equal((await fetch(`${base}/price-choices`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"productUuid":"nope"}' })).status, 404);
  } finally { server.close(); }
});
