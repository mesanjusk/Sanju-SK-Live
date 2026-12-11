import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import {
  catalogueOrder, convert, emptyForm, formProblems, fromPrice, fromView, slugify, templateDocument, templateSummary, toPayload,
} from './productFormModel.mjs';
import { normalizeDesign } from '../../../../IDBackend/platform/designDocument.js';
import { parseProductForm } from '../../../../IDBackend/utils/productForm.js';

const CAT = 'a'.repeat(24);

function filled() {
  const f = emptyForm();
  f.basic = { ...f.basic, title: 'Royal card', category: CAT, description: 'Gold foil', quantityPricing: [{ minQty: '100', maxQty: '499', price: '25' }, { minQty: '500', maxQty: '', price: '20' }, { minQty: '', maxQty: '', price: '' }] };
  f.displayMedia.items = [{ assetUuid: randomUUID(), kind: 'mockup' }, { assetUuid: randomUUID(), kind: 'video' }, { assetUuid: randomUUID(), kind: 'thumbnail' }];
  return f;
}

test('payload matches what the server accepts', () => {
  const f = filled();
  const body = toPayload(f, 'published');
  assert.deepEqual(body.basic.quantityPricing, [{ minQty: 100, maxQty: 499, price: 25 }, { minQty: 500, price: 20 }]);
  assert.equal(body.expectedRevision, undefined);
  const parsed = parseProductForm(body);
  assert.equal(parsed.status, 'published');
  assert.equal(parsed.basic.price, 20);
  assert.equal(fromPrice(f), 20);
  const edit = toPayload({ ...f, id: 'x', revision: 3 });
  assert.equal(parseProductForm(edit, { editing: true }).expectedRevision, 3);
});

test('problems: drafts may be incomplete, publishing needs photos and a description', () => {
  const f = emptyForm();
  assert.deepEqual(formProblems(f).map(p => p[1]), ['Add the product name.', 'Choose a category.']);
  const g = filled();
  assert.deepEqual(formProblems(g, { publishing: true }), []);
  g.displayMedia.items = [{ assetUuid: randomUUID(), kind: 'video' }];
  assert.match(formProblems(g, { publishing: true }).map(p => p[1]).join(' '), /template images are never used as covers/);
  g.basic.quantityPricing = [{ minQty: 100, maxQty: '', price: 5 }, { minQty: 200, maxQty: '', price: 4 }];
  assert.match(formProblems(g).map(p => p[1]).join(' '), /overlap/);
  g.basic.productType = 'digital';
  assert.match(formProblems(g).map(p => p[1]).join(' '), /digital output format/);
});

test('catalogue order puts the thumbnail first and never shows videos', () => {
  const items = [{ kind: 'sample', u: 1 }, { kind: 'video', u: 2 }, { kind: 'photo', u: 3 }, { kind: 'thumbnail', u: 4 }];
  assert.deepEqual(catalogueOrder(items).map(i => i.u), [4, 3, 1]);
});

test('template document uses sections C, D and E and passes server validation', () => {
  const f = filled();
  assert.equal(templateDocument(f), null, 'no size yet');
  const front = randomUUID(), back = randomUUID(), blank = randomUUID();
  f.design = { unit: 'in', width: '5', height: '7', pages: 3 };
  f.production = { ...f.production, unit: 'mm', bleed: 3, safeMargin: 5 };
  f.templateMedia = [{ assetUuid: front, role: 'front' }, { assetUuid: back, role: 'back' }, { assetUuid: blank, role: 'blank' }];
  const doc = templateDocument(f);
  assert.equal(doc.bleed, 0.118);
  assert.deepEqual(doc.pages.map(p => p.background.assetUuid), [front, back, blank]);
  const normal = normalizeDesign(doc);
  assert.equal(normal.pages.length, 3);
  const summary = templateSummary(normal);
  assert.equal(summary.pages, 3);
  assert.equal(summary.textFields, 0);
  // Falls back to the print size when the design size is empty.
  f.design = { unit: 'in', width: '', height: '', pages: 1 };
  f.production = { ...f.production, printWidth: 210, printHeight: 297 };
  assert.equal(normalizeDesign(templateDocument(f)).width, 210);
});

test('helpers', () => {
  assert.equal(slugify('Royal Wedding Card & Envelope — Gold!'), 'royal-wedding-card-and-envelope-gold');
  assert.equal(convert(25.4, 'mm', 'in'), 1);
  const view = { id: 'x', productUuid: randomUUID(), revision: 2, status: 'draft', masterRevision: 1, variantCount: 0, basic: { ...emptyForm().basic, price: 0, quantityPricing: [{ minQty: 1, price: 5 }] }, displayMedia: { items: [], youtubeUrl: '', instagramUrl: '' }, templateMedia: [], design: { unit: 'in', width: null, height: null, pages: 1 }, production: { ...emptyForm().production, printWidth: null, printHeight: null }, seo: { seoTitle: '', seoDescription: '', seoKeywords: '', slug: 'x', searchIndexable: true } };
  const f = fromView(view);
  assert.equal(f.design.width, '');
  assert.deepEqual(f.basic.quantityPricing, [{ minQty: 1, maxQty: '', price: 5 }]);
});
