import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fixtureCatalogue, find, quote } from './helpers/storefrontFixture.js';
import { applyPriceDecisions, checkCatalogue, inspectPrices, priceFingerprint, priceReportCsv, reviewState, toCsv } from '../platform/storefront/priceCheck.js';
import { buildView, catalogueQuery, findProduct, isOpen, productDetail } from '../platform/storefront/view.js';
import { defaultSettings, mergeSettings, parseSettings } from '../platform/storefront/settings.js';
import { bestDiscount, cartQuote, estimate } from '../platform/storefront/estimate.js';
import { mulDiv, percentOf, toPaise } from '../platform/storefront/money.js';
import { matchFileName, parseMerch } from '../platform/storefront/merchandising.js';
import { SERVICE_PAGES, isIndexable, servicePage } from '../platform/storefront/servicePages.js';
import { quotationPdf } from '../platform/storefront/quotationPdf.js';
import { orderForCustomer, orderToken, tokenMatches } from '../platform/storefront/journey.js';
import { dateRange } from '../platform/storefront/marketing.js';
import { cleanAnalyticsEvent } from '../utils/growthAnalytics.js';
import { storefrontEntries } from '../routes/seoRoutes.js';
import * as seo from '../utils/misProductSeo.mjs';

const settings = defaultSettings();
function shop({ merch = new Map(), reviews = new Map(), policy = {}, seen, stats } = {}) {
  const cat = fixtureCatalogue(), s = { ...settings, policy: { ...settings.policy, ...policy } };
  const rows = inspectPrices(cat.products), products = applyPriceDecisions(cat.products, rows, reviews, { hold: s.policy.holdSuspiciousPrices });
  return { cat, rows, products, settings: s, view: buildView({ products, categories: cat.categories, merch, seen, stats, settings: s }) };
}
const item = (view, title) => find(view.items, title);

test('prices typed per 100 are found, explained and never changed', () => {
  const { rows, cat } = shop();
  const flagged = rows.filter((r) => r.issue === 'per_100');
  assert.deepEqual(flagged.map((r) => r.code), ['M 501', 'M 502', 'M 503', 'M 504', 'M 505', 'M 506']);
  const r = flagged.at(-1);
  assert.deepEqual([r.sourcePrice, r.displayPrice, r.suggestedSource, r.suggestedDisplay], [730, 803, 7.3, 8.03]);
  assert.match(r.reason, /100 cards.*SK \(M\) 507 at ₹7\.30/s);
  assert.match(r.conversion, /₹730 \+ 10% markup = ₹803 per card/);
  assert.equal(find(cat.products, 'SK (M) 506').startingPrice, 803); // the source object is untouched
  assert.equal(rows.find((x) => x.code === 'M 335').issue, ''); // a costly card is not an error
  assert.equal(rows.find((x) => x.title === 'Bill Book').issue, 'slab_order');
  assert.equal(rows.find((x) => x.title === 'Invitation Card').issue, 'missing');
  assert.match(priceReportCsv(rows.map((x) => ({ ...x, state: reviewState(x) }))), /M 506,SK \(M\) 506,730,per card,803/);
});

test('a suspicious price is held until an administrator decides, and the decision follows the MIS price', () => {
  const { cat, rows } = shop(), p = find(cat.products, 'SK (M) 506'), i = cat.products.indexOf(p);
  const at = (review, hold = true) => applyPriceDecisions(cat.products, rows, new Map(review ? [[p.productUuid, review]] : []), { hold })[i];
  assert.deepEqual([at().priceOnRequest, at().startingPrice, at().priceHeld], [true, null, true]);
  assert.equal(at(null, false).startingPrice, 803); // policy off: shown as MIS has it
  const fingerprint = priceFingerprint(p);
  assert.equal(at({ decision: 'confirmed', fingerprint }).startingPrice, 803);
  const fixed = at({ decision: 'corrected', fingerprint, correctedSource: 7.3 });
  assert.equal(fixed.startingPrice, 8.03);
  assert.equal(quote(fixed, { qty: 100, selected: ['card'] }).total, 803); // 100 cards, not 80,300
  assert.equal(p._source.variant.originalPrice, 730); // MIS data itself is not edited
  assert.equal(at({ decision: 'proposed', fingerprint, correctedSource: 7.3 }).priceHeld, true); // a proposal is not an approval
  assert.equal(at({ decision: 'corrected', fingerprint: 'older-price', correctedSource: 7.3 }).priceHeld, true); // MIS changed since
});

test('categories: "Add" disappears, names are readable, repeats and placeholders are not listed', () => {
  const { view } = shop();
  assert.deepEqual(view.categories.map((c) => c.name), ['Wedding cards', 'Visiting cards', 'Other printing']);
  assert.ok(!view.categories.some((c) => /add|cmyk/i.test(c.name)));
  assert.deepEqual([item(view, 'Add').quality.state, item(view, 'Add').quality.listed, isOpen(item(view, 'Add'))], ['needs_review', false, false]);
  assert.equal(item(view, 'Wedding Video').category.slug, 'other-printing');
  const [a, b] = ['Invitation Card', 'invitation  cards'].map((t) => item(view, t));
  assert.equal([a, b].filter((x) => x.quality.listed).length, 1);
  assert.ok(a.duplicateOf === b.productUuid || b.duplicateOf === a.productUuid);
  const renamed = buildView({ products: shop().products, categories: shop().cat.categories, settings: { ...settings, categories: { 'g-print': { name: 'Business printing' }, 'g-add': { mergeInto: 'g-print' } } } });
  assert.deepEqual(renamed.categories.map((c) => c.name).sort(), ['Business printing', 'Visiting cards', 'Wedding cards']);
});

test('readiness follows the data: photo, price, staff choice', () => {
  const uuid = item(shop().view, 'SK (M) 510').productUuid, state = (m, policy) => item(shop({ merch: new Map([[uuid, { productUuid: uuid, ...m }]]), policy }).view, 'SK (M) 510').quality;
  assert.deepEqual([state({}).state, state({}).prominent], ['published', true]);
  assert.deepEqual([state({ visibility: 'hidden' }).state, state({ visibility: 'hidden' }).listed], ['hidden', false]);
  assert.equal(state({ availability: 'out_of_stock' }).state, 'out_of_stock');
  assert.deepEqual([state({}, { requireApproval: true }).state, state({ visibility: 'published' }, { requireApproval: true }).state], ['ready', 'published']);
  const { view } = shop();
  assert.equal(item(view, 'SK (M) 508').quality.state, 'incomplete');
  assert.equal(item(view, 'SK (M) 506').quality.state, 'needs_review');
  assert.equal(catalogueQuery(shop({ policy: { showWithoutPhoto: false } }).view, { category: 'wedding-cards' }).total, 2);
});

test('catalogue: photographed cards lead, filters come from real values, numbers can be searched', () => {
  const uuid = item(shop().view, 'SK (M) 508').productUuid;
  const { view } = shop({ merch: new Map([[uuid, { productUuid: uuid, attributes: { language: ['Marathi', 'Hindi'], laserCut: true, productionDays: 5 } }]]) });
  const all = catalogueQuery(view, { category: 'wedding-cards' });
  assert.deepEqual(all.items.slice(0, 2).map((i) => i.code), ['M 333', 'M 510']);
  assert.deepEqual(all.facets.map((f) => f.key).sort(), ['language', 'laserCut', 'productionDays']);
  assert.ok(!all.sorts.some((s) => ['popular', 'best', 'newest'].includes(s.key))); // nothing to rank by yet
  for (const q of ['508', 'm508', 'M-508', 'sk (m) 508', 'marathi laser']) assert.deepEqual(catalogueQuery(view, { q }).items.map((i) => i.code), ['M 508'], q);
  assert.equal(catalogueQuery(view, { language: 'MARATHI', laserCut: '1', productionDays: '7' }).total, 1);
  assert.equal(catalogueQuery(view, { language: 'urdu' }).total, 0);
  const cheap = catalogueQuery(view, { category: 'wedding-cards', max: '10', sort: 'price_low' });
  assert.deepEqual(cheap.items.map((i) => i.price), [7.7, 7.7, 8.03, 9.9]);
  assert.ok(!cheap.items.some((i) => i.code === 'M 501')); // held prices match no price filter
  assert.equal(catalogueQuery(view, { page: '99', sort: '__proto__', category: { $ne: 1 } }).page, 1); // junk is ignored
});

test('product addresses: descriptive, permanent, and every older form still resolves', () => {
  const { view } = shop(), i = item(view, 'SK (M) 508');
  assert.match(i.slug, /^sk-m-508-[0-9a-f]{8}$/);
  for (const key of [i.slug, i.productUuid, 'an-older-name-' + i.productUuid.slice(0, 8)]) assert.equal(findProduct(view, key), i, key);
  assert.equal(findProduct(view, 'visiting-card-matt'), item(view, 'Visiting card Matt'));
  assert.equal(findProduct(view, '../etc'), null);
  const d = productDetail(view, i);
  assert.ok(d.similar.length && d.budget.every((b) => Math.abs(b.price - 7.7) <= 2));
  assert.equal(JSON.stringify(d).includes('originalPrice'), false); // supplier cost never leaves
});

test('estimates add up in whole paise and ignore prices from the browser', () => {
  const s = parseSettings({
    charges: [{ label: 'Foiling', type: 'per_100', rate: 33333 }, { label: 'Insert', type: 'per_piece', rate: 150 }, { label: 'Embossing', type: 'per_100', rate: null }, { label: 'Rush', type: 'percent', rate: 1250 }],
    discounts: [{ label: 'Big order', type: 'percent', value: 500, minQty: 300, active: true }, { label: 'Ended', type: 'flat', value: 99999, minQty: 1, validUntil: '2020-01-01', active: true }],
    delivery: [{ label: 'Pickup', pricePaise: 0 }, { label: 'Courier', pricePaise: 25000 }], tax: { enabled: true, label: 'GST', basisPoints: 1800 },
  });
  const p = find(shop().products, 'SK (M) 508');
  const e = estimate(p, { qty: 350, selected: ['card', 'design', 'printing', 'packing'], extras: ['foiling', 'insert', 'embossing', 'rush'], delivery: 'courier', total: 1, ratePaise: 1 }, { settings: s, quote });
  // 350 × 7.70 + 500 + 3.5 × 350 + 3.5 × 50
  assert.equal(e.lines.filter((l) => l.kind === 'base').reduce((n, l) => n + l.paise, 0), 459500);
  assert.deepEqual(e.lines.filter((l) => l.kind === 'extra').map((l) => l.paise), [116666, 52500, 57438]);
  assert.equal(e.discount.paise, percentOf(459500 + 116666 + 52500 + 57438, 500));
  assert.deepEqual(e.toQuote, ['Embossing']);
  const goods = 686104 - e.discount.paise;
  assert.equal(e.totalPaise, goods + 25000 + percentOf(goods, 1800));
  assert.equal(e.effectivePaise, mulDiv(e.totalPaise, 1, 350));
  assert.match(estimate(p, { qty: 100, extras: ['free-gold'] }, { settings: s, quote }).error, /no longer available/);
  assert.ok(estimate(find(shop().products, 'SK (M) 506'), { qty: 100 }, { settings: s, quote }).priceOnRequest);
  for (const qty of [0, -5, 1.5, 'x', 1e9]) assert.ok(estimate(p, { qty }, { settings: s, quote }).error, String(qty));
  assert.equal(cartQuote(p, { qty: 100, selected: ['card'], extras: ['insert'] }, { settings: { ...s, discounts: [], tax: { enabled: false } }, quote }).total, 920);
  assert.equal(toPaise(1.005 * 100), 10050);
  assert.equal(bestDiscount([], { qty: 1, basePaise: 100, now: new Date() }), null);
});

test('settings refuse invented or broken content', () => {
  for (const [bad, why] of [
    [{ whatsapp: '123' }, /WhatsApp/], [{ analytics: { ga4: '"><script>' } }, /Google Analytics/], [{ locations: [{ name: 'Nagpur', text: 'Short', active: true }] }, /200 characters/],
    [{ charges: [{ label: 'A', type: 'per_piece', rate: 1.5 }] }, /Rate of A/], [{ packages: [{ name: 'A' }, { name: 'a' }] }, /same name/],
  ]) assert.throws(() => parseSettings(bad), why);
  assert.equal(parseSettings({ whatsapp: '+91 93723 33633' }).whatsapp, '919372333633');
  assert.ok(defaultSettings().packages.every((p) => p.pricePaise === null) && defaultSettings().charges.every((c) => c.rate === null)); // no invented prices
  assert.equal(mergeSettings({ whatsapp: '911234567890' }).policy.holdSuspiciousPrices, true); // options added later get their default
});

test('photo file names find their card, and unclear names are left alone', () => {
  const codes = [['M', '508'], ['K', '1204'], ['M', '900'], ['K', '900']].map(([brand, code]) => ({ brand, code, codeLabel: brand + ' ' + code, productUuid: brand + code }));
  const at = (n) => { const m = matchFileName(n, codes); return m && [m.productUuid, m.role]; };
  assert.deepEqual(at('M-508.jpg'), ['M508', 'front']);
  assert.deepEqual(at('sk_m_508 inside.PNG'), ['M508', 'inside']);
  assert.deepEqual(at('SK (M) 508 (2).jpeg'), ['M508', 'front']);
  assert.deepEqual(at('508-back.jpg'), ['M508', 'back']);
  assert.deepEqual(at('k1204 envelope.webp'), ['K1204', 'envelope']);
  assert.equal(at('900.jpg'), null); // in two series
  for (const n of ['IMG_20261225_508123.jpg', 'WhatsApp Image.jpg', '', 'M-999.jpg']) assert.equal(at(n), null, n);
  assert.throws(() => parseMerch({ visibility: 'gone' }), /status/);
  assert.deepEqual(parseMerch({ attributes: { language: 'marathi, HINDI, marathi', inserts: '3', colour: '', nope: 1 } }).attributes, { language: ['Marathi', 'Hindi'], inserts: 3 });
});

test('service pages are complete, and thin ones stay out of the sitemap', () => {
  const { view } = shop();
  for (const p of SERVICE_PAGES) {
    assert.ok(p.title.length <= 60 && p.description.length >= 90 && p.description.length <= 170, `${p.slug}: ${p.title.length}/${p.description.length}`);
    assert.ok(p.related.every(servicePage), p.slug); assert.ok(p.sections.length && p.faqs.length, p.slug);
  }
  assert.equal(new Set(SERVICE_PAGES.map((p) => p.description)).size, SERVICE_PAGES.length);
  const count = (f) => catalogueQuery(view, f, { limit: 1 }).total;
  assert.equal(isIndexable(servicePage('budget-wedding-cards'), count), true);
  assert.equal(isIndexable(servicePage('laser-cut-wedding-cards'), count), false);
  const { pages, products } = storefrontEntries({ view, settings });
  assert.ok(pages.includes('/marathi-wedding-cards') && !pages.includes('/acrylic-wedding-cards'));
  assert.ok(products.every((i) => i.price != null || i.quality.hasPhoto) && !products.some((i) => i.misTitle === 'Add'));
});

test('the quotation PDF is a PDF, and says which kind it is', async () => {
  const shopInfo = { name: 'SANJU SK Digital', address: 'Gondia', phone: '1', site: 'x', hours: 'Mon' };
  const base = { quotationNumber: 'Q-1', createdAt: new Date(), validUntil: new Date(), product: { name: 'कार्ड 508' }, contact: null, estimate: { qty: 100, unit: 'card', lines: [{ label: 'Card', detail: '', paise: 77000 }], totalPaise: 77000, toQuote: [], taxNote: '' } };
  for (const q of [{ ...base, status: 'estimate' }, { ...base, status: 'approved', finalPaise: 70000, approvedAt: new Date(), approvalNote: '' }]) {
    const pdf = await quotationPdf(q, shopInfo);
    assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
    assert.equal(pdf.toString('latin1').match(/\/Type \/Page\b/g).length, 1);
  }
  const web = JSON.parse(readFileSync(new URL('../../IDFrontend/src/config/local-seo.json', import.meta.url))), own = JSON.parse(readFileSync(new URL('../platform/storefront/shop.json', import.meta.url)));
  for (const k of Object.keys(own)) assert.deepEqual(own[k], web[k], k); // one set of shop details
});

test('order links cannot be guessed and show no private details', () => {
  const env = { JWT_SECRET: 'a'.repeat(40) }, id = '0a66b37b-e137-4db8-a8d6-c16e44138dfd', token = orderToken(id, env);
  assert.ok(tokenMatches(id, token, env));
  assert.ok(!tokenMatches(id, token.slice(1), env) && !tokenMatches(id, undefined, env) && !tokenMatches(id, orderToken(id, { JWT_SECRET: 'b'.repeat(40) }), env));
  const order = { _id: '6'.repeat(24), orderUuid: id, orderNumber: 'SK-1', createdAt: new Date(), journey: 'payment_received', finalPaise: 500000, payments: [{ paise: 200000 }], notes: 'secret note', guestKey: 'g', customer: { name: 'Asha', mobile: '9876543210' }, lines: [{ title: 'Card', options: { qty: 300 }, estimate: 10 }], stageHistory: [{ by: 'Ravi', note: 'x', at: new Date() }] };
  const seen = orderForCustomer(order), text = JSON.stringify(seen);
  assert.deepEqual([seen.balancePaise, seen.mobile], [300000, '98******10']);
  assert.doesNotMatch(text, /secret note|9876543210|Ravi|guestKey/);
});

test('the customer page follows the MIS order: work, bill and payment', () => {
  const order = { orderUuid: 'o', orderNumber: 'SK-1', createdAt: new Date(), journey: 'enquiry', stage: 'printing', estimate: 100, lines: [{ title: 'Card', options: { qty: 100 }, estimate: 100 }], mis: { orderNumber: 1203, stage: 'print', amount: 125.5, paid: false } };
  const seen = orderForCustomer(order);
  assert.deepEqual([seen.journey, seen.stage, seen.finalPaise, seen.balancePaise], ['in_production', 'printing', 12550, null], 'the bill is known; what is paid is not');
  assert.deepEqual([orderForCustomer({ ...order, mis: { ...order.mis, paid: true } }).paidPaise, orderForCustomer({ ...order, mis: { ...order.mis, paid: true } }).balancePaise], [12550, 0]);
  const waiting = orderForCustomer({ ...order, stage: 'new', mis: { ...order.mis, stage: 'new_design' } });
  assert.deepEqual([waiting.journey, waiting.finalPaise], ['enquiry', null], 'before printing nothing is called final');
  assert.equal(orderForCustomer({ ...order, finalPaise: 12000 }).finalPaise, 12000, 'a price the customer approved stays');
  assert.equal(orderForCustomer({ ...order, stage: 'cancelled' }).cancelled, true);
  assert.doesNotMatch(JSON.stringify(seen), /1203/);
});

test('analytics keep MIS product IDs and Hindi searches, never contact details; CSV cannot run formulas', () => {
  const id = '0a66b37b-e137-5db8-a8d6-c16e44138dfd', base = { visitorId: '0a66b37b-e137-4db8-a8d6-c16e44138dfd', sessionId: '0a66b37b-e137-4db8-a8d6-c16e44138dfd', path: '/catalogue' };
  assert.equal(cleanAnalyticsEvent({ ...base, event: 'product_view', productId: id }).productId, id);
  assert.equal(cleanAnalyticsEvent({ ...base, event: 'search_empty', keyword: 'लग्न पत्रिका' }).keyword, 'लग्न पत्रिका');
  assert.equal(cleanAnalyticsEvent({ ...base, event: 'search', keyword: '9876543210' }).keyword, '');
  assert.equal(toCsv(['a'], [['=HYPERLINK("x")'], ['-5'], ['x,"y"']]), '\ufeffa\r\n"\'=HYPERLINK(""x"")"\r\n-5\r\n"x,""y"""\r\n');
  const r = dateRange({ from: '2026-12-31', to: '2026-12-01' }, new Date('2026-12-25T20:00:00Z'));
  assert.deepEqual([r.from, r.to], ['2026-12-01', '2026-12-26']); // it is already the 26th in India
});

test('a zero MIS price is shown as "ask for price", never as free', () => {
  const p = { productUuid: 'x', startingPrice: 0, priceOnRequest: false };
  const [out] = applyPriceDecisions([p], [{ issue: 'missing' }], new Map(), { hold: false });
  assert.equal(out.startingPrice, null); assert.equal(out.priceOnRequest, true);
});

test('designs as products: price decided once on the item, own address, old addresses open the first design', () => {
  const pic = (n) => ({ url: `https://res.cloudinary.com/x/${n}.jpg` });
  const theme = (id, name, code, sortOrder) => ({ designUuid: id, itemUuid: 'i-wed', cardRef: 'M:' + code, name, status: 'published', sortOrder, photos: [pic(id)] });
  const cat = fixtureCatalogue({ designs: [theme('g', 'Ganesh', '507', 1), theme('a', 'Zari', '507', 0), theme('w', 'Peacock', '506', 0)] });
  const base = find(cat.products, 'SK (M) 507'), held = find(cat.products, 'SK (M) 506');
  const merch = new Map([[base.productUuid, { productUuid: base.productUuid, name: 'Old name', images: [{ url: 'https://x/own.jpg', role: 'front' }], attributes: { style: ['Royal'] }, badge: 'NEW' }]]);
  const { rows, products } = checkCatalogue(cat.products, new Map(), { hold: true });
  assert.equal(rows.length, cat.products.filter((p) => !p.baseUuid).length, 'staff see one row for a card, not one for each design');
  const view = buildView({ products, categories: cat.categories, merch, settings });
  const [zari, ganesh] = view.listed.filter((i) => i.baseUuid === base.productUuid).sort((a, b) => a.designOrder - b.designOrder);
  assert.deepEqual([zari.name, ganesh.name, ganesh.price, ganesh.attributes.style, ganesh.badge], ['SK (M) 507 – Zari', 'SK (M) 507 – Ganesh', products.find((p) => p.productUuid === base.productUuid).startingPrice, ['Royal'], 'NEW']);
  assert.deepEqual(ganesh.images.map((i) => i.url), [pic('g').url], 'only its own photos');
  assert.ok(!view.items.some((i) => i.unlisted) && !view.listed.some((i) => i.productUuid === base.productUuid));
  assert.deepEqual([view.byUuid.get(products.find((p) => p.designUuid === 'w').productUuid).priceHeld, view.byUuid.get(held.productUuid).priceHeld], [true, true]);
  // Every older address of the card opens its first design.
  for (const id of [base.productUuid, `sk-m-507-${base.productUuid.slice(0, 8)}`]) assert.equal(findProduct(view, id), zari);
  assert.equal(findProduct(view, ganesh.slug), ganesh);
  const page = productDetail(view, ganesh);
  assert.deepEqual([page.baseTitle, page.designs.map((d) => d.name)], ['SK (M) 507', ['SK (M) 507 – Zari']]);
  assert.ok(![...page.similar, ...page.budget].some((c) => c.id === zari.productUuid), 'shown once, not again under More like this');
  // The number finds every design of the card.
  assert.deepEqual(catalogueQuery(view, { q: 'M507' }).items.map((i) => i.name), ['SK (M) 507 – Zari', 'SK (M) 507 – Ganesh']);
  const { misSitemapPaths } = seo;
  assert.ok(!misSitemapPaths(products).includes('/catalogue/' + base.productUuid) && misSitemapPaths(products).includes('/catalogue/' + ganesh.productUuid));
});
