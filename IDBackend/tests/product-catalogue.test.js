import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { randomBytes, randomUUID } from 'node:crypto';
import { createProductCatalogueRouter } from '../routes/productCatalogue.js';
import { catalogueImages, parseProductForm, parseQuantityPricing } from '../utils/productForm.js';
import { fakeDb, withPlatformIndexes } from './helpers/fakeDb.js';

const verify = (req, res, next) => {
  const role = req.headers.authorization?.replace('Bearer ', '');
  if (!role) return res.status(401).json({ message: 'Authorization token is required' });
  req.user = { id: 'u-' + role, role, permissions: {} };
  next();
};
const hex = () => randomBytes(12).toString('hex');
const CAT = hex(), OTHER_CAT = hex(), SUB = hex(), FOREIGN_SUB = hex();

async function server() {
  const db = await withPlatformIndexes(fakeDb());
  await db.collection('categories').insertOne({ _id: CAT, name: 'Wedding cards' });
  await db.collection('categories').insertOne({ _id: OTHER_CAT, name: 'Calendars' });
  await db.collection('subcategories').insertOne({ _id: SUB, name: 'Laser cut', categoryId: CAT });
  await db.collection('subcategories').insertOne({ _id: FOREIGN_SUB, name: 'Wall', categoryId: OTHER_CAT });
  const asset = (resourceType, name, extra = {}) => ({ _id: hex(), assetUuid: randomUUID(), originalUrl: 'https://res.cloudinary.com/demo/' + resourceType + '/upload/v1/' + name, resourceType, visibility: 'public', status: 'active', name, ...extra });
  const media = { photo: asset('image', 'photo.jpg'), mockup: asset('image', 'mockup.jpg'), blank: asset('image', 'blank.png'), video: asset('video', 'reel.mp4'), privatePhoto: asset('image', 'private.jpg', { visibility: 'private' }) };
  for (const a of Object.values(media)) await db.collection('assets').insertOne(a);
  let writes = 0;
  const app = express();
  app.use(express.json());
  app.use('/api/platform/catalogue', createProductCatalogueRouter({ verify, getDb: () => db, toId: id => String(id), newId: hex, onCatalogWrite: () => { writes += 1; } }));
  const listener = await new Promise(resolve => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = 'http://127.0.0.1:' + listener.address().port + '/api/platform/catalogue';
  const call = async (method, path, { body, auth } = {}) => {
    const r = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(auth ? { authorization: 'Bearer ' + auth } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: r.status, body: await r.json().catch(() => null) };
  };
  return { call, db, media, writes: () => writes, close: () => new Promise(r => listener.close(r)) };
}

const form = (s, over = {}) => ({
  basic: { title: 'Royal laser-cut wedding card', sku: 'wc-101', description: 'Gold foil laser-cut card.', category: CAT, subcategory: SUB, productType: 'physical', renderer: 'print', size: '5 x 7 in', material: '300 GSM', quantityPricing: [{ minQty: 100, maxQty: 499, price: 25 }, { minQty: 500, price: 20 }], ...over.basic },
  displayMedia: { items: [{ assetUuid: s.media.mockup.assetUuid, kind: 'mockup' }, { assetUuid: s.media.photo.assetUuid, kind: 'thumbnail', alt: 'Front of card' }, { assetUuid: s.media.video.assetUuid, kind: 'video' }], youtubeUrl: '', instagramUrl: '', ...over.displayMedia },
  templateMedia: over.templateMedia ?? [{ assetUuid: s.media.blank.assetUuid, role: 'blank' }],
  design: { unit: 'in', width: 5, height: 7, pages: 2 },
  production: { unit: 'mm', printWidth: 127, printHeight: 178, dpi: 300, bleed: 3, safeMargin: 5, paperSize: 'A4', paperMaterial: '300 GSM art card', duplex: 'double', digitalFormats: [], deliveryMethods: ['pickup', 'courier'], ...over.production },
  seo: { seoTitle: 'Royal wedding card', seoDescription: 'Laser-cut wedding card printed in Gondia.', seoKeywords: 'wedding card', slug: '', ...over.seo },
  status: over.status ?? 'draft',
});

test('validation: slabs, types, units and catalogue image order', () => {
  assert.deepEqual(parseQuantityPricing([{ minQty: '500', price: '20' }, { minQty: 100, maxQty: 499, price: 25 }]), [{ minQty: 100, maxQty: 499, price: 25 }, { minQty: 500, price: 20 }]);
  assert.throws(() => parseQuantityPricing([{ minQty: 100, price: 25 }, { minQty: 200, price: 20 }]), /overlap/);
  const base = { basic: { title: 'x', category: CAT }, status: 'draft' };
  assert.throws(() => parseProductForm({ ...base, basic: { ...base.basic, productType: 'digital' } }), /digital output format/);
  assert.throws(() => parseProductForm({ ...base, basic: { ...base.basic, sku: 'bad code!' } }), /Product code/);
  assert.throws(() => parseProductForm({ ...base, seo: { slug: 'Bad Slug' } }), /slug/);
  assert.throws(() => parseProductForm({ ...base, design: { width: 5 } }), /both design width and height/);
  assert.throws(() => parseProductForm({ ...base, hacked: 1 }), /unsupported fields/);
  assert.throws(() => parseProductForm(base, { editing: true }), /Revision/);
  assert.throws(() => parseProductForm({ ...base, displayMedia: { items: [{ legacyUrl: 'https://evil.example/x.jpg', kind: 'photo' }] } }), /Existing image/);
  const parsed = parseProductForm({ ...base, basic: { ...base.basic, sku: 'ab-1', price: 99 } });
  assert.equal(parsed.basic.sku, 'AB-1');
  assert.equal(parsed.basic.price, 99);
  assert.equal(parsed.production.dpi, 300);
  assert.deepEqual(catalogueImages([{ kind: 'sample', url: 's' }, { kind: 'video', url: 'v' }, { kind: 'photo', url: 'p' }, { kind: 'thumbnail', url: 't' }, { kind: 'mockup', url: 'm' }, { kind: 'photo', url: 'p2' }], i => i.url), ['t', 'p', 'p2', 'm']);
});

test('create, edit with conflict detection, and template media never become covers', async t => {
  const s = await server();
  t.after(s.close);
  assert.equal((await s.call('POST', '/products', { body: form(s) })).status, 401);
  assert.equal((await s.call('POST', '/products', { auth: 'sales', body: form(s) })).status, 403);
  // A designer may view but not create.
  assert.equal((await s.call('GET', '/products', { auth: 'designer' })).status, 200);
  assert.equal((await s.call('POST', '/products', { auth: 'designer', body: form(s) })).status, 403);

  const created = await s.call('POST', '/products', { auth: 'manager', body: form(s) });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const p = created.body;
  assert.match(p.productUuid, /^[0-9a-f-]{36}$/);
  assert.equal(p.status, 'draft');
  assert.equal(p.basic.sku, 'WC-101');
  assert.equal(p.basic.price, 20);
  // Thumbnail first, then the mockup; the video and the blank template are not catalogue images.
  assert.deepEqual(p.images, [s.media.photo.originalUrl, s.media.mockup.originalUrl]);
  assert.equal(p.templateMedia[0].url, s.media.blank.originalUrl);
  assert.match(p.seo.slug, /^royal-laser-cut-wedding-card-[a-f0-9]{12}$/);
  const stored = await s.db.collection('listings').findOne({ _id: p.id });
  assert.equal(stored.published, false);
  assert.equal(stored.active, true);
  assert.equal(stored.productMaster.kind, 'physical');
  assert.equal(s.writes(), 1);

  // Same SKU on another product is refused.
  assert.equal((await s.call('POST', '/products', { auth: 'manager', body: form(s, { seo: { slug: 'other-card' } }) })).status, 409);
  // Private or unknown media cannot be attached.
  assert.equal((await s.call('POST', '/products', { auth: 'manager', body: form(s, { basic: { sku: 'X1' }, displayMedia: { items: [{ assetUuid: s.media.privatePhoto.assetUuid, kind: 'photo' }] } }) })).status, 422);
  assert.equal((await s.call('POST', '/products', { auth: 'manager', body: form(s, { basic: { sku: 'X2' }, displayMedia: { items: [{ assetUuid: s.media.video.assetUuid, kind: 'photo' }] } }) })).status, 422);
  // Subcategory must belong to the category.
  assert.equal((await s.call('POST', '/products', { auth: 'manager', body: form(s, { basic: { sku: 'X3', subcategory: FOREIGN_SUB } }) })).status, 422);

  const edit = { ...form(s, { basic: { title: 'Royal card v2', productType: 'hybrid' }, production: { digitalFormats: ['pdf'] } }), expectedRevision: p.revision };
  const saved = await s.call('PUT', '/products/' + p.id, { auth: 'manager', body: edit });
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  assert.equal(saved.body.basic.title, 'Royal card v2');
  assert.equal(saved.body.basic.productType, 'hybrid');
  assert.equal(saved.body.masterRevision, 2);
  assert.equal(saved.body.seo.slug, p.seo.slug, 'the URL does not change when the title does');
  // A second save from the stale copy is refused.
  assert.equal((await s.call('PUT', '/products/' + p.id, { auth: 'manager', body: edit })).status, 409);

  // Publishing needs the permission and a complete product.
  const noPhotos = { ...form(s, { status: 'published', displayMedia: { items: [] } }), expectedRevision: saved.body.revision };
  const refused = await s.call('PUT', '/products/' + p.id, { auth: 'manager', body: noPhotos });
  assert.equal(refused.status, 422);
  assert.match(refused.body.message, /template images are not used as covers/);
  const pub = await s.call('PUT', '/products/' + p.id, { auth: 'manager', body: { ...form(s, { status: 'published' }), expectedRevision: saved.body.revision } });
  assert.equal(pub.status, 200);
  assert.equal(pub.body.status, 'published');

  const list = await s.call('GET', '/products', { auth: 'viewer' });
  assert.equal(list.body.products[0].status, 'published');
  assert.equal(list.body.products[0].templateMediaCount, 1);
});

test('legacy products keep their existing images; new URLs must come from the library', async t => {
  const s = await server();
  t.after(s.close);
  const old = 'https://res.cloudinary.com/old/image/upload/v1/legacy.jpg';
  await s.db.collection('listings').insertOne({ _id: hex(), productUuid: randomUUID(), title: 'Old card', description: 'd', category: CAT, images: [old], price: 10, active: true, published: true, slug: 'old-card' });
  const [row] = await s.db.collection('listings').find({}).toArray();
  const view = (await s.call('GET', '/products/' + row._id, { auth: 'manager' })).body;
  assert.deepEqual(view.displayMedia.items.map(i => [i.legacyUrl, i.kind]), [[old, 'thumbnail']]);
  assert.equal(view.revision, 0);
  assert.equal(view.status, 'published');
  const body = { ...form(s, { status: 'published', seo: { slug: '' }, displayMedia: { items: view.displayMedia.items.map(({ legacyUrl, kind }) => ({ legacyUrl, kind })) } }), expectedRevision: 0 };
  const saved = await s.call('PUT', '/products/' + row._id, { auth: 'manager', body });
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  assert.deepEqual(saved.body.images, [old]);
  assert.equal(saved.body.seo.slug, 'old-card');
  const sneaky = { ...body, expectedRevision: saved.body.revision, displayMedia: { items: [{ legacyUrl: 'https://res.cloudinary.com/other/image/upload/v1/x.jpg', kind: 'photo' }] } };
  assert.equal((await s.call('PUT', '/products/' + row._id, { auth: 'manager', body: sneaky })).status, 422);
});

test('bulk publish/hide and delete with dependency checks', async t => {
  const s = await server();
  t.after(s.close);
  const a = (await s.call('POST', '/products', { auth: 'admin', body: form(s, { basic: { sku: 'A1' } }) })).body;
  const b = (await s.call('POST', '/products', { auth: 'admin', body: form(s, { basic: { sku: 'B1', description: '' }, seo: { slug: 'b1' } }) })).body;
  const c = (await s.call('POST', '/products', { auth: 'admin', body: form(s, { basic: { sku: 'C1' }, seo: { slug: 'c1' } }) })).body;

  assert.equal((await s.call('POST', '/products/bulk', { auth: 'designer', body: { ids: [a.id], action: 'publish' } })).status, 403);
  const pub = await s.call('POST', '/products/bulk', { auth: 'manager', body: { ids: [a.id, b.id], action: 'publish' } });
  assert.deepEqual(pub.body.done, [a.id]);
  assert.match(pub.body.skipped[0].reason, /description/);
  const hide = await s.call('POST', '/products/bulk', { auth: 'manager', body: { ids: [a.id], action: 'hide' } });
  assert.deepEqual(hide.body.done, [a.id]);
  assert.equal((await s.db.collection('listings').findOne({ _id: a.id })).active, false);

  // Products with orders or templates are never deleted.
  await s.db.collection('orders').insertOne({ _id: hex(), listing: a.id, productUuid: a.productUuid });
  await s.db.collection('design_templates').insertOne({ templateUuid: randomUUID(), designUuid: randomUUID(), productUuid: b.productUuid });
  assert.equal((await s.call('DELETE', '/products/' + c.id, { auth: 'manager' })).status, 200);
  const blocked = await s.call('DELETE', '/products/' + a.id, { auth: 'admin' });
  assert.equal(blocked.status, 409);
  assert.match(blocked.body.message, /1 order/);
  const bulkDelete = await s.call('POST', '/products/bulk', { auth: 'admin', body: { ids: [a.id, b.id], action: 'delete' } });
  assert.deepEqual(bulkDelete.body.done, []);
  assert.equal(bulkDelete.body.skipped.length, 2);
  // Designers cannot delete.
  assert.equal((await s.call('DELETE', '/products/' + b.id, { auth: 'designer' })).status, 403);
  assert.equal(await s.db.collection('listings').countDocuments({}), 2);
});
