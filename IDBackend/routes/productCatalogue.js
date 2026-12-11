// Admin product form API (sections A–F) on the existing `listings` collection.
// Every product type uses it. Permissions are granular and checked here:
// products.view / create / edit / publish / delete.

import express from 'express';
import { randomUUID } from 'node:crypto';
import { can } from '../platform/permissions.js';
import { slugForListing } from '../utils/productSeo.js';
import {
  ProductFormError, catalogueImages, parseProductForm, publishProblems, statusFlags, statusOf,
} from '../utils/productForm.js';

const OBJECT_ID = /^[a-f0-9]{24}$/i;
const BULK_ACTIONS = { publish: 'published', draft: 'draft', hide: 'hidden' };

class HttpError extends Error {
  constructor(status, message, extra = {}) { super(message); this.status = status; this.extra = extra; }
}

/**
 * deps: {
 *   verify(req,res,next)  staff session
 *   getDb()               MongoDB Db
 *   toId(string)          string -> stored _id (ObjectId in production)
 *   newId()               new _id for a product
 *   onCatalogWrite()      clear storefront caches after a change
 * }
 */
export function createProductCatalogueRouter(deps) {
  const router = express.Router();
  const db = () => deps.getDb();
  const listings = () => db().collection('listings');
  const staff = permission => (req, res, next) => deps.verify(req, res, () => {
    if (can(req.user, permission)) return next();
    res.status(403).json({ message: 'You do not have permission for this action.' });
  });
  const wrap = fn => (req, res) => Promise.resolve(fn(req, res)).catch(error => {
    if (error instanceof ProductFormError) return res.status(422).json({ message: error.message });
    if (error instanceof HttpError) return res.status(error.status).json({ message: error.message, ...error.extra });
    if (error?.code === 11000) return res.status(409).json({ message: 'Another product already uses this product code or URL slug.' });
    console.error('Product catalogue error:', error?.name ?? 'Error');
    res.status(500).json({ message: 'The product could not be saved. Please try again.' });
  });
  router.use((_req, res, next) => { res.set('Cache-Control', 'private, no-store'); next(); });

  async function findListing(id) {
    if (!OBJECT_ID.test(String(id))) throw new HttpError(404, 'Product not found.');
    const row = await listings().findOne({ _id: deps.toId(id) });
    if (!row) throw new HttpError(404, 'Product not found.');
    return row;
  }

  async function checkCategory({ category, subcategory }) {
    const cat = await db().collection('categories').findOne({ _id: deps.toId(category) }, { projection: { _id: 1 } });
    if (!cat) throw new ProductFormError('Choose a category that exists.');
    if (subcategory) {
      const sub = await db().collection('subcategories').findOne({ _id: deps.toId(subcategory) }, { projection: { categoryId: 1 } });
      if (!sub) throw new ProductFormError('Choose a subcategory that exists.');
      if (String(sub.categoryId) !== String(category)) throw new ProductFormError('That subcategory belongs to another category.');
    }
  }

  // Media are resolved from the library on the server; client URLs are never trusted.
  async function resolveMedia(form, current) {
    const uuids = [...new Set([...form.displayMedia.items.map(i => i.assetUuid), ...form.templateMedia.map(t => t.assetUuid)].filter(Boolean))];
    const assets = uuids.length
      ? await db().collection('assets').find({ assetUuid: { $in: uuids }, visibility: 'public', status: 'active' }, { projection: { _id: 1, assetUuid: 1, originalUrl: 1, resourceType: 1, name: 1 } }).toArray()
      : [];
    const byUuid = new Map(assets.map(a => [a.assetUuid, a]));
    const missing = uuids.filter(u => !byUuid.has(u));
    if (missing.length) throw new ProductFormError(missing.length + ' selected media item(s) are no longer in the media library. Remove them and try again.');

    const known = new Set([...(current?.images ?? []), ...(current?.displayMedia ?? []).map(i => i.legacyUrl).filter(Boolean)]);
    const displayItems = form.displayMedia.items.map(item => {
      if (item.legacyUrl) {
        // Only images this product already had may be kept by URL.
        if (!known.has(item.legacyUrl)) throw new ProductFormError('Add new images through the media library.');
        return { legacyUrl: item.legacyUrl, url: item.legacyUrl, kind: item.kind, alt: item.alt, resourceType: 'image' };
      }
      const asset = byUuid.get(item.assetUuid);
      if (item.kind === 'video' ? asset.resourceType !== 'video' : asset.resourceType !== 'image') {
        throw new ProductFormError((item.kind === 'video' ? 'Videos' : 'Photos, mockups, samples and thumbnails') + ' must be ' + (item.kind === 'video' ? 'video' : 'image') + ' files.');
      }
      return { assetUuid: asset.assetUuid, url: asset.originalUrl, kind: item.kind, alt: item.alt, resourceType: asset.resourceType };
    });
    const templateMedia = form.templateMedia.map(t => {
      const asset = byUuid.get(t.assetUuid);
      if (asset.resourceType !== 'image') throw new ProductFormError('Template media must be image files (PNG, JPG, WebP or SVG).');
      return { assetUuid: asset.assetUuid, url: asset.originalUrl, name: asset.name ?? '', role: t.role, ...(t.page ? { page: t.page } : {}) };
    });
    const images = catalogueImages(displayItems, i => i.url);
    const assetIdByUrl = new Map(assets.map(a => [a.originalUrl, a._id]));
    const legacy = images.filter(u => !assetIdByUrl.has(u));
    if (legacy.length) {
      const rows = await db().collection('assets').find({ originalUrl: { $in: legacy }, visibility: 'public', status: 'active' }, { projection: { _id: 1, originalUrl: 1 } }).toArray();
      rows.forEach(r => assetIdByUrl.set(r.originalUrl, r._id));
    }
    return { displayItems, templateMedia, images, imageAssetIds: images.map(u => assetIdByUrl.get(u) ?? null) };
  }

  async function assertUnique(field, value, selfId) {
    if (!value) return;
    const clash = await listings().findOne({ [field]: value }, { projection: { _id: 1 } });
    if (clash && String(clash._id) !== String(selfId)) {
      throw new HttpError(409, field === 'sku' ? 'Another product already uses this product code.' : 'Another product already uses this URL slug.');
    }
  }

  function fieldsFor(form, media, { id }) {
    const b = form.basic;
    return {
      title: b.title, description: b.description, category: b.category, subcategory: b.subcategory,
      religions: b.religions, size: b.size, material: b.material, customizationDetails: b.customizationDetails,
      badge: b.badge, quantityPricing: b.quantityPricing, price: b.price, renderer: b.renderer,
      images: media.images, imageAssetIds: media.imageAssetIds,
      displayMedia: media.displayItems, templateMedia: media.templateMedia,
      youtubeUrl: form.displayMedia.youtubeUrl, instagramUrl: form.displayMedia.instagramUrl,
      designSpec: form.design, production: form.production,
      seoTitle: form.seo.seoTitle, seoDescription: form.seo.seoDescription, seoKeywords: form.seo.seoKeywords,
      slug: form.seo.slug || slugForListing(b.title, id), searchIndexable: form.seo.searchIndexable,
      ...statusFlags(form.status),
      updatedAt: new Date(),
    };
  }

  function requirePublishable(form, media) {
    if (form.status !== 'published') return;
    const problems = publishProblems(form, { displayImages: media.images.length });
    if (problems.length) throw new HttpError(422, 'Complete these before publishing: ' + problems.join(' '), { problems });
  }

  router.get('/products', staff('products.view'), wrap(async (_req, res) => {
    const rows = await listings().find({}, {
      projection: { _id: 1, productUuid: 1, title: 1, sku: 1, slug: 1, category: 1, subcategory: 1, price: 1, images: 1, renderer: 1, active: 1, published: 1, updatedAt: 1, createdAt: 1, productMaster: 1, templateMedia: 1 },
    }).sort({ createdAt: -1 }).limit(5000).toArray();
    res.json({
      products: rows.map(r => ({
        id: String(r._id), productUuid: r.productUuid ?? null, title: r.title, sku: r.sku ?? '', slug: r.slug ?? '',
        category: r.category ?? '', subcategory: r.subcategory ?? '', price: r.price ?? 0, image: r.images?.[0] ?? null,
        renderer: r.renderer ?? 'print', productType: r.productMaster?.kind ?? 'physical', status: statusOf(r),
        templateMediaCount: r.templateMedia?.length ?? 0, updatedAt: r.updatedAt ?? r.createdAt ?? null,
      })),
    });
  }));

  router.get('/products/:id', staff('products.view'), wrap(async (req, res) => {
    res.json(formView(await findListing(req.params.id)));
  }));

  router.post('/products', staff('products.create'), wrap(async (req, res) => {
    const form = parseProductForm(req.body);
    if (form.status === 'published' && !can(req.user, 'products.publish')) throw new HttpError(403, 'You can save drafts; publishing needs the publish permission.');
    await checkCategory(form.basic);
    const media = await resolveMedia(form, null);
    requirePublishable(form, media);
    const _id = deps.newId();
    const fields = fieldsFor(form, media, { id: _id });
    await assertUnique('sku', form.basic.sku, _id);
    await assertUnique('slug', fields.slug, _id);
    const now = new Date();
    const doc = {
      _id, productUuid: randomUUID(), ...fields, ...(form.basic.sku ? { sku: form.basic.sku } : {}),
      favorite: '0', createdAt: now, formRevision: 1,
      productMaster: { revision: 1, kind: form.basic.productType, variants: [], showForQuotes: false },
    };
    await listings().insertOne(doc);
    await deps.onCatalogWrite?.();
    res.status(201).json(formView(doc));
  }));

  router.put('/products/:id', staff('products.edit'), wrap(async (req, res) => {
    const current = await findListing(req.params.id);
    const form = parseProductForm(req.body, { editing: true });
    const before = statusOf(current);
    if ((before === 'published') !== (form.status === 'published') && !can(req.user, 'products.publish')) {
      throw new HttpError(403, 'Publishing or unpublishing needs the publish permission.');
    }
    await checkCategory(form.basic);
    const media = await resolveMedia(form, current);
    requirePublishable(form, media);
    const fields = fieldsFor(form, media, { id: current._id });
    // The URL a product was first published under stays unless someone changes it on purpose.
    if (!form.seo.slug && current.slug) fields.slug = current.slug;
    await assertUnique('sku', form.basic.sku, current._id);
    await assertUnique('slug', fields.slug, current._id);

    const filter = { _id: current._id, ...revisionFilter(form.expectedRevision) };
    const set = { ...fields };
    const unset = {};
    if (form.basic.sku) set.sku = form.basic.sku; else unset.sku = '';
    const kindBefore = current.productMaster?.kind ?? 'physical';
    if (form.basic.productType !== kindBefore || !current.productMaster) {
      const master = current.productMaster ?? { revision: 0, variants: [], showForQuotes: false };
      set.productMaster = {
        ...master, kind: form.basic.productType, revision: (master.revision ?? 0) + 1,
        ...(form.basic.productType === 'digital' ? { showForQuotes: false } : {}),
      };
      filter.$or = current.productMaster ? [{ 'productMaster.revision': master.revision }] : [{ productMaster: { $exists: false } }];
    }
    const result = await listings().updateOne(filter, { $set: set, ...(Object.keys(unset).length ? { $unset: unset } : {}), $inc: { formRevision: 1 } });
    if (result.matchedCount !== 1) throw new HttpError(409, 'Someone else changed this product. Reload it, then make your changes again.');
    await deps.onCatalogWrite?.();
    res.json(formView(await findListing(req.params.id)));
  }));

  router.post('/products/bulk', (req, res, next) => deps.verify(req, res, next), wrap(async (req, res) => {
    {
      const { ids, action } = req.body ?? {};
      if (!Array.isArray(ids) || !ids.length || ids.length > 200 || ids.some(id => !OBJECT_ID.test(String(id)))) throw new ProductFormError('Select 1 to 200 products.');
      const needed = action === 'delete' ? 'products.delete' : 'products.publish';
      if (!Object.hasOwn(BULK_ACTIONS, action) && action !== 'delete') throw new ProductFormError('Choose publish, draft, hide or delete.');
      if (!can(req.user, needed)) throw new HttpError(403, 'You do not have permission for this action.');
      const done = [], skipped = [];
      for (const id of [...new Set(ids.map(String))]) {
        const row = await listings().findOne({ _id: deps.toId(id) });
        if (!row) { skipped.push({ id, reason: 'Not found.' }); continue; }
        if (action === 'delete') {
          const blockers = await deleteBlockers(row);
          if (blockers.length) { skipped.push({ id, title: row.title, reason: blockers.join(' ') }); continue; }
          await listings().deleteOne({ _id: row._id });
          done.push(id);
          continue;
        }
        const status = BULK_ACTIONS[action];
        if (status === 'published') {
          const problems = publishProblems({ basic: { description: row.description ?? '', productType: row.productMaster?.kind ?? 'physical', price: row.price ?? 0, quantityPricing: row.quantityPricing ?? [] } }, { displayImages: row.images?.length ?? 0 });
          if (problems.length) { skipped.push({ id, title: row.title, reason: problems.join(' ') }); continue; }
        }
        await listings().updateOne({ _id: row._id }, { $set: { ...statusFlags(status), updatedAt: new Date() }, $inc: { formRevision: 1 } });
        done.push(id);
      }
      if (done.length) await deps.onCatalogWrite?.();
      res.json({ done, skipped });
    }
  }));

  router.delete('/products/:id', staff('products.delete'), wrap(async (req, res) => {
    const row = await findListing(req.params.id);
    const blockers = await deleteBlockers(row);
    if (blockers.length) throw new HttpError(409, 'This product cannot be deleted: ' + blockers.join(' ') + ' Hide it instead.', { blockers });
    await listings().deleteOne({ _id: row._id });
    await deps.onCatalogWrite?.();
    res.json({ deleted: String(row._id) });
  }));

  async function deleteBlockers(row) {
    const out = [];
    const orders = await db().collection('orders').countDocuments(row.productUuid ? { $or: [{ listing: row._id }, { productUuid: row.productUuid }] } : { listing: row._id });
    if (orders) out.push('It has ' + orders + ' order(s).');
    if (row.productUuid) {
      const templates = await db().collection('design_templates').countDocuments({ productUuid: row.productUuid });
      if (templates) out.push('It has ' + templates + ' design template(s).');
      const designs = await db().collection('design_documents').countDocuments({ productUuid: row.productUuid, kind: 'design' });
      if (designs) out.push('Customers have ' + designs + ' saved design(s) for it.');
    }
    return out;
  }

  return router;
}

export function revisionFilter(expected) {
  return expected === 0
    ? { formRevision: { $exists: false } }
    : { formRevision: expected };
}

/** The form's view of a stored product (also used to prefill the editor). */
export function formView(row) {
  const items = row.displayMedia?.length
    ? row.displayMedia.map(i => ({ ...(i.assetUuid ? { assetUuid: i.assetUuid } : { legacyUrl: i.legacyUrl }), kind: i.kind, alt: i.alt ?? '', url: i.url, resourceType: i.resourceType ?? 'image' }))
    // Products saved before this form: their catalogue images become photos.
    : (row.images ?? []).map((url, index) => ({ legacyUrl: url, kind: index === 0 ? 'thumbnail' : 'photo', alt: '', url, resourceType: 'image' }));
  return {
    id: String(row._id),
    productUuid: row.productUuid ?? null,
    revision: row.formRevision ?? 0,
    createdAt: row.createdAt ?? null,
    updatedAt: row.updatedAt ?? null,
    masterRevision: row.productMaster?.revision ?? 0,
    variantCount: row.productMaster?.variants?.length ?? 0,
    status: statusOf(row),
    basic: {
      title: row.title ?? '', sku: row.sku ?? '', description: row.description ?? '',
      category: String(row.category ?? ''), subcategory: String(row.subcategory ?? ''), religions: row.religions ?? '',
      productType: row.productMaster?.kind ?? 'physical', renderer: row.renderer ?? 'print',
      size: row.size ?? '', material: row.material ?? '', customizationDetails: row.customizationDetails ?? '',
      badge: row.badge ?? '', price: row.price ?? 0, quantityPricing: row.quantityPricing ?? [],
    },
    displayMedia: { items, youtubeUrl: row.youtubeUrl ?? '', instagramUrl: row.instagramUrl ?? '' },
    templateMedia: (row.templateMedia ?? []).map(t => ({ assetUuid: t.assetUuid, role: t.role, ...(t.page ? { page: t.page } : {}), url: t.url, name: t.name ?? '' })),
    design: { unit: row.designSpec?.unit ?? 'in', width: row.designSpec?.width ?? null, height: row.designSpec?.height ?? null, pages: row.designSpec?.pages ?? 1 },
    production: {
      unit: row.production?.unit ?? 'mm', printWidth: row.production?.printWidth ?? null, printHeight: row.production?.printHeight ?? null,
      dpi: row.production?.dpi ?? 300, bleed: row.production?.bleed ?? 0, safeMargin: row.production?.safeMargin ?? 0,
      paperSize: row.production?.paperSize ?? '', paperMaterial: row.production?.paperMaterial ?? '', duplex: row.production?.duplex ?? 'single',
      digitalFormats: row.production?.digitalFormats ?? [], deliveryMethods: row.production?.deliveryMethods ?? [],
    },
    seo: { seoTitle: row.seoTitle ?? '', seoDescription: row.seoDescription ?? '', seoKeywords: row.seoKeywords ?? '', slug: row.slug ?? '', searchIndexable: row.searchIndexable !== false },
    images: row.images ?? [],
  };
}
