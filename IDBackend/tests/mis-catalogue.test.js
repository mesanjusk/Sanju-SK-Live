import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { readFileSync } from 'node:fs';
import express from 'express';
import { addonLabels, buildCatalog, priceQuote, toPublicProduct, verifyQuoteToken, toFeet } from '../utils/misCatalog.js';
import { readOnlyMis, MIS_READ_COLLECTIONS, misCatalogueEnabled } from '../utils/misReadOnly.js';
import { createMisCatalogueRouter } from '../routes/misCatalogue.js';

const groups = [
  { Item_group_uuid: 'g-print', Item_group: 'Commercial Printing', groupType: 'finished_goods' },
  { Item_group_uuid: 'g-flex', Item_group: 'Flex Banners', parentGroup_uuid: 'g-print', groupType: 'finished_goods' },
  { Item_group_uuid: 'g-raw', Item_group: 'Paper Stock', groupType: 'raw_materials' },
  { Item_group_uuid: 'g-wed', Item_group: 'Wedding Stationery', groupType: 'finished_goods' },
];
const items = [
  { Item_uuid: 'i-flex', Item_name: 'Star Flex', Item_group: 'flex banners', itemType: 'finished_item', defaultPurchaseRate: 7, preferredVendorUuids: ['v1'] },
  { Item_uuid: 'i-vc', Item_name: 'Visiting Card', Item_group: 'Commercial Printing' },
  { Item_uuid: 'i-paper', Item_name: 'Art Paper', Item_group: 'Paper Stock', itemType: 'raw_material' },
  { Item_uuid: 'i-raw-grp', Item_name: 'Ink', Item_group: 'Paper Stock', itemType: 'finished_item' },
  { Item_uuid: 'i-off', Item_name: 'Old', Item_group: 'Commercial Printing', isActive: false },
  { Item_uuid: '', Item_name: 'No uuid', Item_group: 'Commercial Printing' },
  { Item_uuid: 'i-norate', Item_name: 'Letterhead', Item_group: 'Commercial Printing' },
  { Item_uuid: 'i-byname', Item_name: 'Sticker Sheet', Item_group: 'Commercial Printing' },
];
const rateCards = [
  { rateCard_uuid: 'r1', itemUuid: 'i-flex', pricingType: 'per_sqft', ratePerSqft: 12, minBillingSqft: 10, gstPercent: 18, notes: 'supplier X cost 7' },
  { rateCard_uuid: 'r2', itemUuid: 'i-vc', pricingType: 'slab', minQty: 100, slabs: [
    { minQty: 100, maxQty: 499, ratePerPiece: 1.5 }, { minQty: 500, maxQty: 0, flatPrice: 600 }] },
  { rateCard_uuid: 'r3', itemUuid: 'i-paper', pricingType: 'per_piece', ratePerPiece: 3 },
  { rateCard_uuid: 'r4', itemUuid: '', itemName: 'sticker sheet', pricingType: 'per_piece', ratePerPiece: 5 },
];
const weddingParent = {
  Item_uuid: 'i-wed', Item_name: 'Wedding Card', Item_group: 'Wedding Stationery',
  weddingCardSubcategories: [{ code: 'M', label: 'SK (M)' }],
  weddingCardVariants: [
    { brand: 'M', code: '1234', originalPrice: 20, markupPercent: 10, discountPercent: 0, printingCharge: 150, packingCharge: 50, designCharge: 300,
      nameLabelCharge: 1, notes: 'secret supplier note', images: [{ url: 'https://res.cloudinary.com/x/a.jpg', publicId: 'a' }] },
    { brand: 'M', code: '9999', originalPrice: 15, images: [] },
    { brand: 'M', code: '5555', originalPrice: 15, isDeleted: true, images: [{ url: 'https://x/y.jpg', publicId: 'y' }] },
  ],
};
const inputs = { groups, items, rateCards, weddingParent };

test('publishes only finished, active, priced items and imaged wedding designs', () => {
  const c = buildCatalog(inputs);
  const titles = c.products.map((p) => p.title).sort();
  assert.deepEqual(titles, ['SK (M) 1234', 'Star Flex', 'Sticker Sheet', 'Visiting Card']);
  assert.equal(c.skipped.noRateCard, 1);
  assert.equal(c.skipped.rateCardMatchedByName, 1);
  assert.equal(c.skipped.weddingArchived, 1);
  assert.equal(c.skipped.notFinishedItem, 2);
  assert.equal(c.skipped.weddingDesigns, 3);
  assert.equal(c.skipped.hiddenGroup, 1);
  assert.equal(c.skipped.weddingWithoutImage, 1);
  assert.deepEqual(c.categories.map((x) => x.name), ['Commercial Printing', 'Flex Banners', 'Wedding Stationery']);
  assert.equal(c.categories.find((x) => x.name === 'Flex Banners').parentId, 'g-print');
});

test('hidden item UUIDs are never published', () => {
  const c = buildCatalog({ ...inputs, hiddenItemUuids: ['i-vc', 'i-wed'] });
  assert.deepEqual(c.products.map((p) => p.title), ['Star Flex', 'Sticker Sheet']);
});

test('product UUIDs are stable across rebuilds', () => {
  const a = buildCatalog(inputs).products.map((p) => p.productUuid);
  const b = buildCatalog(inputs).products.map((p) => p.productUuid);
  assert.deepEqual(a, b);
  assert.ok(a.every((u) => /^[0-9a-f-]{36}$/.test(u)));
});

test('public products and quotes never contain cost, cipher, markup, vendor or notes', () => {
  const c = buildCatalog(inputs);
  const forbidden = /originalPrice|codedPrice|markup|discountPercent|supplier|Vendor|defaultPurchaseRate|notes|publicId|breakdown|contribution|_source/i;
  for (const p of c.products) {
    assert.doesNotMatch(JSON.stringify(toPublicProduct(p)), forbidden);
    const q = priceQuote(p, { qty: 500, width: 4, height: 6, sizeUnit: 'ft' }, { secret: 's', now: new Date('2026-12-11T00:00:00Z') });
    assert.doesNotMatch(JSON.stringify(q), forbidden);
  }
  // The cipher letters of the supplier cost (20 -> "AY") must not appear as a field value.
  assert.doesNotMatch(JSON.stringify(c.products.map(toPublicProduct)), /"AY"/);
});

test('square-foot quote uses MIS minimum billing area, units and GST', () => {
  const flex = buildCatalog(inputs).products.find((p) => p.title === 'Star Flex');
  const q = priceQuote(flex, { qty: 2, width: 24, height: 36, sizeUnit: 'in' }, { now: new Date() });
  // 2 ft x 3 ft = 6 sq ft, billed at the 10 sq ft minimum: 10 x 12 x 2 = 240, + 18% GST.
  assert.equal(q.subtotal, 240);
  assert.equal(q.gst, 43.2);
  assert.equal(q.total, 283.2);
  assert.equal(toFeet(304.8, 'mm'), 1);
  assert.equal(priceQuote(flex, { qty: 1, width: 0, height: 2 }).error, 'Enter width and height in ft, in, cm or mm');
});

test('slab quote and minimum quantity follow the MIS rate card', () => {
  const vc = buildCatalog(inputs).products.find((p) => p.title === 'Visiting Card');
  assert.equal(priceQuote(vc, { qty: 200 }).total, 300);
  assert.equal(priceQuote(vc, { qty: 1000 }).total, 600);
  assert.match(priceQuote(vc, { qty: 50 }).error, /Minimum quantity is 100/);
});

test('wedding quote matches the MIS wedding formula and ignores public markup overrides', () => {
  const card = buildCatalog(inputs).products.find((p) => p.kind === 'wedding_card');
  const q = priceQuote(card, { qty: 200, markupPercent: 0, discountPercent: 100 });
  // card 20 x 1.10 = 22 x 200 = 4400; design 300; printing 150 x 2; packing 50 x 2.
  assert.equal(q.total, 4400 + 300 + 300 + 100);
  const onlyCard = priceQuote(card, { qty: 100, selected: ['card'] });
  assert.deepEqual(onlyCard.lines.map((l) => l.label), ['Card rate']);
  assert.match(priceQuote(card, { qty: 10, selected: ['bogus'] }).error, /Invalid services/);
});

test('quote tokens verify, expire and reject tampering', () => {
  const vc = buildCatalog(inputs).products.find((p) => p.title === 'Visiting Card');
  const now = new Date('2026-12-11T10:00:00Z');
  const q = priceQuote(vc, { qty: 200 }, { secret: 'k', now });
  assert.equal(verifyQuoteToken(q.quoteToken, 'k', now.getTime()).total, 300);
  assert.equal(verifyQuoteToken(q.quoteToken, 'k', now.getTime() + 31 * 60000), null);
  assert.equal(verifyQuoteToken(q.quoteToken.replace(/^./, 'x'), 'k', now.getTime()), null);
  assert.equal(verifyQuoteToken('garbage.sig', 'k'), null);
});

test('read-only MIS facade exposes only reads on the allowed collections', async () => {
  const calls = [];
  const cursor = { limit: () => cursor, toArray: async () => [] };
  const db = { collection: (name) => new Proxy({}, { get: (_, method) => {
    calls.push(`${name}.${String(method)}`);
    if (method === 'find') return () => cursor;
    if (method === 'findOne') return async () => null;
    return () => { throw Error('write attempted'); };
  } }) };
  const mis = readOnlyMis(db);
  assert.deepEqual(Object.keys(mis).sort(), ['find', 'findOne']);
  assert.ok(Object.isFrozen(mis));
  await mis.find('items', {});
  await mis.findOne('ratecards', {});
  await assert.rejects(mis.find('customers', {}), /not readable/);
  await assert.rejects(mis.find('orders', {}), /not readable/);
  await assert.rejects(mis.find('items', { $where: 'x' }), /\$where/);
  assert.deepEqual(calls, ['items.find', 'ratecards.findOne']);
  assert.deepEqual([...MIS_READ_COLLECTIONS], ['itemgroups', 'items', 'ratecards', 'item_web_profiles', 'item_designs', 'item_options', 'item_price_tables']);
});

test('switched off unless both the flag and the URI are set', () => {
  assert.equal(misCatalogueEnabled({}), false);
  assert.equal(misCatalogueEnabled({ MIS_CATALOGUE_ENABLED: '1' }), false);
  assert.equal(misCatalogueEnabled({ MIS_DATABASE_URI: 'mongodb://x/MIS' }), false);
  assert.equal(misCatalogueEnabled({ MIS_CATALOGUE_ENABLED: '1', MIS_DATABASE_URI: 'mongodb://x/MIS' }), true);
});

async function serve(router) {
  const app = express();
  app.use('/api/mis-catalogue', router);
  const server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  return { base: `http://127.0.0.1:${server.address().port}/api/mis-catalogue`, close: () => server.close() };
}

test('router returns 503 when off and serves safe data when on', async () => {
  const off = await serve(createMisCatalogueRouter({ env: {} }));
  assert.equal((await fetch(`${off.base}/products`)).status, 503);
  off.close();

  const fake = { find: async (name) => ({ itemgroups: groups, items, ratecards: rateCards })[name],
    findOne: async (name, filter) => (name === 'items' && String(filter.Item_name).includes('wedding') ? weddingParent : null) };
  const env = { MIS_CATALOGUE_ENABLED: '1', MIS_DATABASE_URI: 'mongodb://x/MIS', MIS_QUOTE_SECRET: 'k', MIS_SHOW_UNPRICED: '0', MIS_SHOW_WITHOUT_IMAGE: '0' };
  const on = await serve(createMisCatalogueRouter({ env, connect: async () => fake }));
  const products = await (await fetch(`${on.base}/products?category=g-print`)).json();
  assert.deepEqual(products.result.map((p) => p.title), ['Visiting Card', 'Sticker Sheet']);
  const status = await (await fetch(`${on.base}/status`)).json();
  assert.equal(status.products, 4);
  const quote = await (await fetch(`${on.base}/price-quote`, { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ productUuid: products.result[0].productUuid, qty: 200 }) })).json();
  assert.equal(quote.result.total, 300);
  assert.ok(quote.result.quoteToken);
  assert.equal((await fetch(`${on.base}/products/nope`)).status, 404);
  on.close();

  const broken = await serve(createMisCatalogueRouter({ env, connect: async () => { throw Error('down'); } }));
  assert.equal((await fetch(`${broken.base}/categories`)).status, 503);
  broken.close();
});

test('vendored MIS pricing files are unchanged copies', () => {
  const hash = (f) => crypto.createHash('sha256').update(readFileSync(new URL(`../utils/misPricing/${f}`, import.meta.url))).digest('hex');
  assert.equal(hash('rateCardPricing.js'), PINNED.rateCardPricing);
  assert.equal(hash('weddingCardPricing.js'), PINNED.weddingCardPricing);
  assert.equal(hash('optionPricing.js'), PINNED.optionPricing);
  assert.equal(hash('priceTablePricing.js'), PINNED.priceTablePricing);
});

const PINNED = {
  rateCardPricing: '6525ed987e389446c20a36b4fb965885e34a4faaad42f24f79841401354b98ca',
  weddingCardPricing: '0b70aa160aabf50cd1847cf48f612da9ab02e41301a4d2bb13ae8c7deb8cea50',
  optionPricing: '07db7d19023eb154380e7e7d64ecacb4dfb6bb38699bcc86e5c12147a1ff8c2e',
  priceTablePricing: '1962aee3665ce81b905b6a77dc934aafce950634d3abe314d25894980e9c1439',
};

test('optional publishing of unpriced items and imageless wedding designs', () => {
  const c = buildCatalog({ ...inputs, publishUnpriced: true, publishWithoutImage: true });
  const letterhead = c.products.find((p) => p.title === 'Letterhead');
  assert.equal(letterhead.kind, 'price_on_request');
  assert.equal(toPublicProduct(letterhead).priceOnRequest, true);
  assert.equal(letterhead.startingPrice, null);
  assert.match(priceQuote(letterhead, { qty: 10 }).error, /priced on request/);
  const blank = c.products.find((p) => p.title === 'SK (M) 9999');
  assert.equal(toPublicProduct(blank).imagePlaceholder, true);
  assert.ok(priceQuote(blank, { qty: 100 }).total > 0);
  // Raw materials, inactive and archived records still never appear.
  assert.ok(!c.products.some((p) => ['Art Paper', 'Ink', 'Old', 'SK (M) 5555'].includes(p.title)));
  assert.equal(c.skipped.unpricedPublished, 1);
  assert.equal(c.skipped.withoutImagePublished, 1);
  for (const p of c.products) assert.doesNotMatch(JSON.stringify(toPublicProduct(p)), /originalPrice|markup|_source|notes/);
});

test('MIS Website Items details: photos, text, slug and draft/hidden status', () => {
  const webProfiles = [
    { itemUuid: 'i-vc', status: 'published', description: 'Thick matt cards', badge: 'NEW', size: '3.5 x 2 in',
      images: [{ url: 'https://res.cloudinary.com/x/p.jpg', kind: 'photo', alt: 'Back' }, { url: 'https://res.cloudinary.com/x/t.jpg', kind: 'thumbnail', alt: 'Front' },
        { url: 'http://insecure/x.jpg', kind: 'photo' }],
      youtubeUrl: 'https://evil.example/v', instagramUrl: 'https://www.instagram.com/p/1',
      seo: { slug: 'matt-visiting-card', seoTitle: 'Matt cards' },
      templateMedia: [{ url: 'https://res.cloudinary.com/x/secret-art.png' }], production: { paperMaterial: 'vendor stock' } },
    { itemUuid: 'i-flex', status: 'hidden' },
    { itemUuid: 'i-norate', status: 'draft' },
  ];
  const c = buildCatalog({ ...inputs, publishUnpriced: true, webProfiles });
  assert.equal(c.products.some((p) => p.itemUuid === 'i-flex'), false);
  assert.equal(c.products.some((p) => p.itemUuid === 'i-norate'), false);
  assert.equal(c.skipped.hiddenOnWebsite, 2);
  const vc = c.products.find((p) => p.itemUuid === 'i-vc');
  assert.deepEqual(vc.images, ['https://res.cloudinary.com/x/t.jpg', 'https://res.cloudinary.com/x/p.jpg']);
  assert.equal(vc.imagePlaceholder, false);
  assert.equal(vc.slug, 'matt-visiting-card');
  const out = toPublicProduct(vc);
  assert.equal(out.details.description, 'Thick matt cards');
  assert.equal(out.details.youtubeUrl, '');
  assert.equal(out.details.instagramUrl, 'https://www.instagram.com/p/1');
  const json = JSON.stringify(out);
  assert.ok(!json.includes('secret-art') && !json.includes('vendor stock'));
  // Items without website details are unchanged.
  const sticker = c.products.find((p) => p.title === 'Sticker Sheet');
  assert.equal(toPublicProduct(sticker).details, undefined);
});

test('every design is a product of its own; its item leaves the lists but its old address keeps working', () => {
  const pic = (n) => `https://res.cloudinary.com/dmvvfvlrc/${n}.jpg`;
  const designs = [
    { designUuid: 'd-vc-2', itemUuid: 'i-vc', name: 'Doctor Blue 12', code: 'VC-012', status: 'published', sortOrder: 2, description: 'For clinics', optionsOff: ['o-lam'],
      photos: [{ url: pic('b'), alt: 'blue' }],
      templates: [{ templateUuid: 't1', name: 'Front', side: 'front', active: true, layout: { secret: 1 }, background: { url: 'https://x/bg.png' } },
        { templateUuid: 't2', name: 'Old', active: false }],
      originals: [{ publicId: 'private/print', name: 'print.pdf' }] },
    { designUuid: 'd-vc-1', itemUuid: 'i-vc', name: 'Shop Opening', status: 'published', sortOrder: 1, photos: [{ url: pic('a') }] },
    { designUuid: 'd-vc-draft', itemUuid: 'i-vc', name: 'Draft', status: 'draft', photos: [{ url: 'https://x/d.jpg' }] },
    { designUuid: 'd-vc-nophoto', itemUuid: 'i-vc', name: 'No photo', status: 'published', photos: [] },
    // The card's own record adds photos; a hidden one takes the card off the website.
    { designUuid: 'd-w1', itemUuid: 'i-wed', weddingBrand: 'M', weddingCode: '1234', status: 'published',
      photos: [{ url: pic('w') }], templates: [{ templateUuid: 'tw', name: 'Front', side: 'front' }] },
    { designUuid: 'd-w2', itemUuid: 'i-wed', weddingBrand: 'M', weddingCode: '9999', status: 'hidden', photos: [] },
    // Designs of a card number.
    { designUuid: 'd-hidden-card', itemUuid: 'i-wed', cardRef: 'M:9999', name: 'Lotus', status: 'published', photos: [{ url: pic('l') }] },
  ];
  const options = [{ optionUuid: 'o-lam', name: 'Lamination', scope: 'all', selection: 'one', status: 'active',
    choices: [{ choiceUuid: 'l0', label: 'Without', isDefault: true }, { choiceUuid: 'l1', label: 'With', priceType: 'per_piece', amount: 2 }] }];
  const c = buildCatalog({ ...inputs, designs, options, publishWithoutImage: true });
  const item = c.products.find((p) => p.title === 'Visiting Card'), own = c.products.filter((p) => p.baseUuid === item.productUuid);
  assert.equal(item.unlisted, true);
  assert.deepEqual(own.map((p) => p.title), ['Visiting Card – Shop Opening', 'Visiting Card – Doctor Blue 12'], 'in the order staff gave');
  assert.equal(new Set(c.products.map((p) => p.productUuid)).size, c.products.length);
  const group = c.categories.find((x) => x.categoryId === item.categoryId);
  assert.equal(group.productCount, c.products.filter((p) => p.categoryId === item.categoryId && !p.unlisted).length);
  const [first, blue] = own.map((p) => toPublicProduct(p));
  assert.deepEqual([blue.images, blue.startingPrice, blue.designCode, blue.baseTitle], [[pic('b')], item.startingPrice, 'VC-012', 'Visiting Card']);
  assert.deepEqual(blue.templates, [{ templateUuid: 't1', name: 'Front', side: 'front' }]);
  assert.equal(blue.details.description, 'For clinics');
  // An add-on can be switched off for one design.
  assert.deepEqual([first.options?.length, blue.options], [1, undefined]);
  assert.equal(priceQuote(own[0], { qty: 200, addons: { 'o-lam': 'l1' } }).subtotal, 700);
  assert.match(priceQuote(own[1], { qty: 200, addons: { 'o-lam': 'l1' } }).error, /no longer available/);
  assert.deepEqual(toPublicProduct(item, { others: own }).designs.map((d) => [d.name, d.image, d.photos]), [['Shop Opening', pic('a'), 1], ['Doctor Blue 12', pic('b'), 1]]);
  assert.equal(toPublicProduct(item).designs, undefined, 'lists stay small');
  const card = toPublicProduct(c.products.find((p) => p.kind === 'wedding_card' && p.code === '1234'));
  assert.deepEqual([card.images, card.designUuid, card.unlisted], [['https://res.cloudinary.com/x/a.jpg', pic('w')], 'd-w1', undefined]);
  assert.ok(!c.products.some((p) => p.code === '9999'), 'a hidden card hides its designs too');
  const json = JSON.stringify(c.products.map((p) => toPublicProduct(p, { others: own })));
  assert.doesNotMatch(json, /private\/print|print\.pdf|secret|bg\.png|d-vc-draft/);
});

test('one wedding card number, many designs, each with add-ons on top of the card price', () => {
  const pic = (n) => `https://res.cloudinary.com/dmvvfvlrc/${n}.jpg`;
  const design = (id, name, sortOrder, more = {}) => ({ designUuid: id, itemUuid: 'i-wed', cardRef: 'M:1234', name, status: 'published', sortOrder, photos: [{ url: pic(id + '-1') }, { url: pic(id + '-2') }], ...more });
  const choice = (id, amount = 0, priceType = amount ? 'per_piece' : 'none') => ({ choiceUuid: id, label: id, priceType, amount, isDefault: !amount });
  const option = (id, itemUuids, choices, more = {}) => ({ optionUuid: id, name: id, scope: 'item', itemUuids, selection: 'one', status: 'active', choices, ...more });
  const options = [
    option('series', ['wedding:M'], [choice('without'), choice('doori', 3)]),
    option('card', ['wedding:M:1234'], [choice('single'), choice('both', 1.5)]),
    option('other-series', ['wedding:K'], [choice('a'), choice('b', 1)]),
    option('all-but', [], [choice('c'), choice('d', 1)], { scope: 'all', excludeItemUuids: ['wedding:M:1234'] }),
    // Price not entered yet: not offered to customers.
    option('no-price', ['wedding:M'], [choice('without'), { ...choice('acrylic'), priceType: 'per_piece' }]),
  ];
  const c = buildCatalog({ ...inputs, options, designs: [design('ganesh', 'Ganesh', 0), design('peacock', 'Peacock', 1, { optionsOff: ['series'] })] });
  const [ganesh, peacock] = c.products.filter((p) => p.baseUuid);
  assert.deepEqual([ganesh.title, peacock.title], ['SK (M) 1234 – Ganesh', 'SK (M) 1234 – Peacock']);
  assert.deepEqual([ganesh.kind, ganesh.brand, ganesh.code, ganesh.images.length], ['wedding_card', 'M', '1234', 2]);
  assert.deepEqual([ganesh, peacock].map((p) => p.options.map((o) => o.optionUuid)), [['card', 'series'], ['card']]);
  // The card's own price stays as it was: 4400 + 300 + 300 + 100 for 200 cards.
  const plain = priceQuote(ganesh, { qty: 200 }), full = priceQuote(ganesh, { qty: 200, addons: { series: 'doori', card: 'both' } });
  assert.equal(plain.total, priceQuote(c.products.find((p) => p.unlisted), { qty: 200 }).total);
  assert.equal(full.total, plain.total + 200 * 4.5);
  assert.deepEqual(full.inputs.addons.map((a) => a.label), ['card: both', 'series: doori']);
});

test('add-on options: both sides, frame and installation priced on top, staff-only details never leak', () => {
  const options = [
    { optionUuid: 'o-sides', name: 'Printing sides', scope: 'item', itemUuids: ['i-vc'], selection: 'one', required: true, status: 'active',
      choices: [{ choiceUuid: 's1', label: 'Single side', priceType: 'none', isDefault: true, production: { vendorUuid: 'v-secret', costAmount: 0.1 } },
        { choiceUuid: 's2', label: 'Both sides', priceType: 'per_piece', amount: 0.5 }] },
    { optionUuid: 'o-frame', name: 'Frame', scope: 'group', groupNames: ['Flex Banners'], selection: 'one', status: 'active',
      choices: [{ choiceUuid: 'f1', label: 'With frame', priceType: 'per_running_ft', amount: 20 }] },
    { optionUuid: 'o-inst', name: 'Installation', scope: 'all', selection: 'many', status: 'active',
      choices: [{ choiceUuid: 'i1', label: 'With installation', priceType: 'flat', amount: 300 }, { choiceUuid: 'i2', label: 'Lamination', priceType: 'per_sqft', amount: 8 }] },
    { optionUuid: 'o-off', name: 'Old', scope: 'all', status: 'hidden', choices: [{ choiceUuid: 'x', label: 'x', priceType: 'flat', amount: 1 }] },
  ];
  const c = buildCatalog({ ...inputs, options });
  const vc = c.products.find((p) => p.title === 'Visiting Card');
  const flex = c.products.find((p) => p.title === 'Star Flex');
  const wed = c.products.find((p) => p.kind === 'wedding_card');
  assert.deepEqual(vc.options.map((o) => o.optionUuid), ['o-inst', 'o-sides']);
  assert.deepEqual(vc.options[0].choices.map((x) => x.choiceUuid), ['i1']); // no sq-ft lamination on cards
  assert.deepEqual(flex.options.map((o) => o.optionUuid).sort(), ['o-frame', 'o-inst']);
  assert.deepEqual(wed.options.map((o) => o.optionUuid), ['o-inst'], 'an option for all products is for wedding cards too');
  assert.doesNotMatch(JSON.stringify(c.products.map(toPublicProduct)), /v-secret|costAmount|production/);

  // 200 cards both sides: slab 1.5 x 200 = 300 + 0.5 x 200 = 100
  const q1 = priceQuote(vc, { qty: 200, addons: { 'o-sides': 's2' } });
  assert.equal(q1.subtotal, 400);
  assert.deepEqual(q1.inputs.addons.map((a) => a.label), ['Printing sides: Both sides']);
  assert.equal(priceQuote(vc, { qty: 200 }).subtotal, 300); // single side is the default
  assert.deepEqual([priceQuote(vc, { qty: 200 }).inputs.addons.map((a) => a.label), priceQuote(vc, { qty: 200 }).lines.length], [['Printing sides: Single side'], 1], 'a free default is named, but is no line of ₹0');
  assert.deepEqual([addonLabels(vc, { 'o-sides': 's2' }), addonLabels(vc, {}), addonLabels(vc, { gone: 'x' })], [['Printing sides: Both sides'], ['Printing sides: Single side'], []]);
  assert.match(priceQuote(vc, { qty: 200, addons: { 'o-sides': 'nope' } }).error, /valid/);

  // Flex 6 x 3 ft, 1 piece: 18 sq ft x 12 = 216; frame 18 running ft x 20 = 360; installation 300; lamination 18 x 8 = 144; GST 18%
  const q2 = priceQuote(flex, { qty: 1, width: 6, height: 3, sizeUnit: 'ft', addons: { 'o-frame': 'f1', 'o-inst': ['i1', 'i2'] } });
  assert.equal(q2.subtotal, 1020);
  assert.equal(q2.gst, 183.6);
  assert.equal(q2.lines.length, 4);
});
