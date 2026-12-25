import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { SHOP, mergeCards, money, photo, plainQuery, priceText, productMessage, waLink, withParams } from './lib.mjs';
import { graph, jsonLd, meta, productData } from './seo.mjs';

test('prices read naturally and a missing price is never a number', () => {
  assert.equal(money(7.7), '₹7.70'); assert.equal(money(150000), '₹1,50,000');
  assert.equal(priceText({ price: 7.7, unit: 'card' }), '₹7.7 / card'); assert.equal(priceText({ price: null }), 'Ask for price');
});

test('the WhatsApp message has the agreed lines and keeps blanks to fill in', () => {
  const text = productMessage({ product: { kind: 'wedding_card', name: 'SK (M) 508', code: 'M 508', url: '/catalogue/x' }, origin: 'https://www.sanjusk.in', qty: 300, estimatePaise: 386000, choices: ['Printing'] });
  assert.deepEqual(text.split('\n').filter(Boolean), ['Hello SANJU SK Digital,', 'I am interested in this wedding card.', 'Product: SK (M) 508', 'Product Code: M 508', 'Product Link: https://www.sanjusk.in/catalogue/x', 'Quantity: 300', 'Estimated Amount: ₹3,860 (website estimate)', 'Wedding Date:', 'Delivery Location:', 'Selected Customisations: Printing', 'Please share the final quotation and delivery details.']);
  assert.equal(decodeURIComponent(waLink('919372333633', text).split('?text=')[1]), text);
  assert.match(waLink('', 'x'), /^https:\/\/wa\.me\/919372333633/);
});

test('filter addresses drop empty parts, page 1 and the usual order', () => {
  assert.equal(withParams('/shop/wedding-cards', { min: '10', style: 'Royal' }, { page: 1, sort: 'recommended', min: '' }), '/shop/wedding-cards?style=Royal');
  assert.deepEqual(plainQuery({ category: '', q: 'x', min: 0, max: null, qty: null, photos: false, attrs: { style: ['Royal', 'Floral'] }, sort: 'price_low' }), { q: 'x', min: '0', style: 'Royal,Floral', sort: 'price_low' });
});

test('a card that moved between pages is shown once; photos are resized', () => {
  assert.deepEqual(mergeCards([{ id: 1 }, { id: 2 }], [{ id: 2 }, { id: 3 }]).map((c) => c.id), [1, 2, 3]);
  assert.equal(photo('https://res.cloudinary.com/demo/image/upload/v1/a.jpg', 480), 'https://res.cloudinary.com/demo/image/upload/c_limit,w_480,q_auto,f_auto/v1/a.jpg');
  assert.equal(photo('https://example.com/a.jpg', 480), 'https://example.com/a.jpg');
});

test('structured data never claims a price that is not shown, and cannot break out of its script', () => {
  const p = { name: '</script><b>', url: '/shop/wedding-cards/x', price: null, images: [], code: 'M 501', category: { name: 'Wedding cards' }, description: '', specs: [], availability: 'available' };
  const data = productData(p); assert.equal(data.offers, undefined); assert.ok(!jsonLd(graph(data)).includes('</script>'));
  const m = meta({ title: 'T', description: 'D', path: '/x', index: false }); assert.equal(m.robots.index, false); assert.match(String(m.alternates.canonical), /\/x$/);
});

test('shop details match the ones the server uses', () => {
  const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8')), site = read('../config/local-seo.json'), server = read('../../../IDBackend/platform/storefront/shop.json');
  for (const key of ['address', 'businessName', 'siteUrl', 'mapUrl', 'instagramUrl']) assert.deepEqual(server[key], site[key], key);
  assert.equal(server.phone.replace(/\D/g, ''), site.phone.replace(/\D/g, ''));
  assert.equal(SHOP.tel.replace(/\D/g, ''), site.phone.replace(/\D/g, '')); assert.ok(SHOP.street.includes(site.address.streetAddress)); assert.equal(SHOP.map, site.mapUrl); assert.equal(SHOP.instagram, site.instagramUrl);
});
