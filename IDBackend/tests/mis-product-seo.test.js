import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { createSeoRouter } from '../routes/seoRoutes.js';
import { createMisCatalogueRouter } from '../routes/misCatalogue.js';
import { misProductMetadata, readMisProduct } from '../utils/misProductSeo.mjs';

async function serve(t, app) {
  const server = await new Promise(resolve => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  t.after(() => { server.closeAllConnections(); server.close(); });
  return server.address().port;
}
const host = 'https://www.sanjusk.in';
const env = { MIS_CATALOGUE_ENABLED: '1', MIS_DATABASE_URI: 'mongodb://test' };
const rows = {
  itemgroups: [{ Item_group_uuid: 'g', Item_group: 'Signs' }],
  items: ['acrylic', 'hidden-sign', 'browse-only'].map(x => ({ Item_uuid: x, Item_name: x, Item_group_uuid: 'g', Item_group: 'Signs' })),
  item_web_profiles: [
    { itemUuid: 'acrylic', status: 'published', seo: { slug: 'acrylic-sign', seoTitle: 'Acrylic sign' } },
    { itemUuid: 'hidden-sign', status: 'hidden' },
    { itemUuid: 'browse-only', status: 'published', seo: { searchIndexable: false } },
  ],
};
const legacy = async () => ({ products: [{ slug: 'existing-listing' }], categories: [] });

test('both XML sitemaps include public MIS canonical UUIDs and keep legacy links', async t => {
  const app = express();
  const mis = createMisCatalogueRouter({ env, connect: async () => ({ find: async name => rows[name] || [], findOne: async () => null }) });
  app.use('/_sk-store/api/mis-catalogue', mis);
  app.use(createSeoRouter({ misCatalog: mis.seoCatalog, loadSeo: legacy }));
  const port = await serve(t, app);
  const runtime = { env: { ...env, SK_EMBEDDED_PORT: String(port) } };
  const product = await readMisProduct('acrylic-sign', runtime);
  assert.ok(product);
  const meta = misProductMetadata(product, host, 'Sanju SK');
  assert.equal(meta.title, 'Acrylic sign | Sanju SK');
  assert.equal(meta.alternates.canonical, host + '/catalogue/' + product.productUuid);
  assert.deepEqual(misProductMetadata(await readMisProduct(product.productUuid, runtime), host, 'Sanju SK'), meta);
  const catalogue = await mis.catalog();
  assert.equal(catalogue.products.length, 2);
  const browse = catalogue.products.find(p => p.title === 'browse-only');
  assert.equal(misProductMetadata(browse, host, '').robots.index, false);
  assert.equal(await readMisProduct('hidden-sign', runtime), null);
  for (const path of ['/sitemap.xml', '/sitemap-products.xml']) {
    const res = await fetch('http://127.0.0.1:' + port + path);
    const xml = await res.text();
    assert.equal(res.status, 200);
    assert.ok(xml.includes('<loc>' + meta.alternates.canonical + '</loc>'));
    assert.ok(xml.includes('<loc>' + host + '/products/existing-listing</loc>'));
    assert.ok(!xml.includes(browse.productUuid));
    assert.ok(!xml.includes('/catalogue/acrylic-sign'));
    assert.ok(!xml.includes('hidden-sign'));
  }
});

test('MIS upstream failure is retryable, not a successful empty sitemap or permanent product 404', async t => {
  const app = express();
  const mis = createMisCatalogueRouter({ env, connect: async () => { throw new Error('synthetic outage'); } });
  app.use('/_sk-store/api/mis-catalogue', mis);
  app.use(createSeoRouter({ misCatalog: mis.seoCatalog, loadSeo: legacy }));
  const port = await serve(t, app);
  const res = await fetch('http://127.0.0.1:' + port + '/sitemap-products.xml');
  assert.equal(res.status, 503);
  assert.equal(res.headers.get('retry-after'), '30');
  assert.equal(await readMisProduct('acrylic-sign', { env: { ...env, SK_EMBEDDED_PORT: port } }), undefined);
});

test('legacy-only sitemap remains available when the MIS feature is disabled', async t => {
  const app = express();
  app.use(createSeoRouter({ loadSeo: legacy }));
  const port = await serve(t, app);
  const res = await fetch('http://127.0.0.1:' + port + '/sitemap-products.xml');
  assert.equal(res.status, 200);
  assert.ok((await res.text()).includes('/products/existing-listing'));
});

test('a failed visibility read does not add unverified products to search', async t => {
  const app = express();
  const mis = createMisCatalogueRouter({ env, connect: async () => ({
    find: async name => { if (name === 'item_web_profiles') throw new Error('visibility read failed'); return rows[name] || []; },
    findOne: async () => null,
  }) });
  app.use('/_sk-store/api/mis-catalogue', mis);
  app.use(createSeoRouter({ misCatalog: mis.seoCatalog, loadSeo: legacy }));
  const port = await serve(t, app);
  const base = 'http://127.0.0.1:' + port;
  assert.equal((await fetch(base + '/_sk-store/api/mis-catalogue/products')).status, 200);
  assert.equal((await fetch(base + '/sitemap.xml')).status, 503);
  assert.equal((await fetch(base + '/_sk-store/api/mis-catalogue/seo-product/acrylic-sign')).status, 503);
});
