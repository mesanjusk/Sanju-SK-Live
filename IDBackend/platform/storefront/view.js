// The shop as customers see it: MIS products joined with website details,
// clean categories, filters built from real values, search, sorting and pages.
// Pure functions over data already loaded, so they are easy to test.

import { ATTRIBUTES, FILTER_KEYS, attributesFromMis, cleanText, describeAttributes, slugify } from './attributes.js';
import { findDuplicates, isPlaceholderName, productQuality } from './quality.js';

export const PAGE_SIZE = 24;
const OTHER = { id: 'other-printing', slug: 'other-printing', name: 'Other printing' };
// MIS group names that mean nothing to a customer. Admin → Catalogue can rename them.
const DEFAULT_CATEGORIES = { 'cmyk print': OTHER, 'wedding card': { slug: 'wedding-cards', name: 'Wedding cards' }, 'visiting card': { slug: 'visiting-cards', name: 'Visiting cards' } };
const IMAGE_ROLES = ['front', 'inside', 'back', 'envelope', 'detail', ''];

/** MIS groups to public categories: placeholders, blanks and repeats fold away. */
export function buildCategories(misCategories, overrides = {}) {
  const byId = new Map(misCategories.map((c) => [c.categoryId, c]));
  const target = new Map(); // MIS id -> public category
  const bySlug = new Map();
  const resolve = (misId, hops = 0) => {
    if (target.has(misId)) return target.get(misId);
    const c = byId.get(misId), o = overrides[misId] || {};
    let out;
    if (o.mergeInto && byId.has(o.mergeInto) && hops < 5) out = resolve(o.mergeInto, hops + 1);
    else {
      const preset = o.name ? null : DEFAULT_CATEGORIES[String(c?.name || '').trim().toLowerCase()];
      const named = o.name ? { name: o.name, slug: slugify(o.name) }
        : preset || (!c || isPlaceholderName(c.name) ? OTHER : { name: c.name, slug: slugify(c.name) || OTHER.slug });
      out = bySlug.get(named.slug);
      if (!out) { out = { slug: named.slug, name: named.name, hidden: Boolean(o.hidden) }; bySlug.set(named.slug, out); }
      else if (o.name) out.name = o.name;
    }
    target.set(misId, out);
    return out;
  };
  for (const c of misCategories) resolve(c.categoryId);
  return { of: (misId) => resolve(misId), all: bySlug };
}

const shortId = (uuid) => uuid.slice(0, 8);
// By card number, then name; the designs of one item keep the order staff gave them.
const naturalCode = (p) => `${p.brand || '~'}:${String(p.code || '').padStart(6, '0')}:${p.baseUuid ? `${p.baseTitle.toLowerCase()}:${String(p.designOrder).padStart(5, '0')}` : p.name.toLowerCase()}`;

function imagesOf(product, merch) {
  const mis = product.imagePlaceholder ? [] : (product.images || []).map((url, i) => ({ url, alt: product.imageAlts?.[i] || '', role: '' }));
  const own = (merch?.images || []).map((i) => ({ url: i.url, alt: i.alt || '', role: i.role || '', width: i.width, height: i.height }));
  const seen = new Set();
  // MIS photos lead unless staff placed a front photo on the website.
  const ordered = own.some((i) => i.role === 'front') ? [...own, ...mis] : [...mis, ...own];
  return ordered.filter((i) => !seen.has(i.url) && seen.add(i.url))
    .sort((a, b) => IMAGE_ROLES.indexOf(a.role) - IMAGE_ROLES.indexOf(b.role)).slice(0, 12);
}

/**
 * @param products internal MIS products after price decisions
 * @param merch    Map productUuid -> website details
 * @param stats    Map productUuid -> { views, saves, orders }
 * @param seen     Map productUuid -> Date the design or its photo was first added to the website
 */
/** What staff set on the website for an item also holds for its designs, except its name, photos and wording. */
function detailsOf(p, merch) {
  const own = merch.get(p.productUuid), item = p.baseUuid && merch.get(p.baseUuid);
  if (!item) return own || null;
  const { name: _name, images: _images, description: _text, featured: _featured, ...shared } = item;
  return { ...shared, ...own, attributes: { ...(shared.attributes || {}), ...(own?.attributes || {}) } };
}

export function buildView({ products, categories, merch = new Map(), stats = new Map(), seen = new Map(), settings }) {
  const cats = buildCategories(categories, settings.categories);
  const withImages = products.map((p) => {
    const images = imagesOf(p, merch.get(p.productUuid));
    return images.length ? { ...p, images: images.map((i) => i.url), imageList: images, imagePlaceholder: false } : { ...p, images: [], imageList: [], imagePlaceholder: true };
  });
  const repeats = findDuplicates(withImages);
  const items = withImages.map((p) => {
    const m = detailsOf(p, merch);
    const quality = productQuality(p, m, { duplicateOf: repeats.get(p.productUuid), requireApproval: settings.policy.requireApproval });
    const category = cats.of(p.categoryId);
    const attributes = { ...attributesFromMis(p), ...(m?.attributes || {}) };
    const wedding = p.kind === 'wedding_card';
    const name = m?.name || p.title.trim(); // the same name as in the existing shop
    const slug = `${slugify(name) || 'product'}-${shortId(p.productUuid)}`;
    const s = stats.get(p.productUuid) || { views: 0, saves: 0, orders: 0 };
    const item = {
      productUuid: p.productUuid, kind: p.kind, brand: p.brand || '', code: p.code || '',
      codeLabel: wedding ? `${p.brand} ${p.code}` : (p.details?.sku || ''),
      name, slug, url: `/shop/${category.slug}/${slug}`,
      // The product's existing page, which stays the one search engines list.
      pageUrl: '/catalogue/' + (p.details && p.slug ? p.slug : p.productUuid), category: { slug: category.slug, name: category.name },
      images: p.imageList, price: p.startingPrice, priceHeld: Boolean(p.priceHeld), unit: p.pricing?.unit || 'Nos',
      pricing: p.pricing, minQty: Math.max(1, Number(m?.minQty) || Number(p.pricing?.minQty) || 1),
      description: m?.description || p.details?.description || '', badge: m?.badge || p.details?.badge || '',
      attributes, availability: m?.availability || 'available', featured: Boolean(m?.featured), sortOrder: Number(m?.sortOrder) || 0,
      videoUrl: m?.videoUrl || p.details?.youtubeUrl || '', inclusions: m?.inclusions || [], exclusions: m?.exclusions || [], faqs: m?.faqs || [],
      customisation: p.details?.customizationDetails || '', deliveryNote: m?.deliveryNote || '',
      addedAt: seen.get(p.productUuid) || null, views: s.views, saves: s.saves, orders: s.orders,
      seo: { title: p.details?.seoTitle || '', description: p.details?.seoDescription || '', indexable: p.details?.searchIndexable !== false && m?.searchIndexable !== false },
      quality, duplicateOf: repeats.get(p.productUuid) || null, ...(p.baseUuid ? { baseUuid: p.baseUuid, baseTitle: p.baseTitle, designName: p.designName || p.designCode, designOrder: p.designOrder } : {}), ...(p.unlisted ? { unlisted: true } : {}), misSlug: p.details ? p.slug : '', misTitle: p.title, itemUuid: p.itemUuid,
    };
    item.text = [name, p.title, p.designCode || '', `${p.brand || ''}${p.code || ''}`, item.codeLabel, category.name, item.description,
      ...Object.entries(attributes).flatMap(([k, v]) => (Array.isArray(v) ? v : v === true ? [ATTRIBUTES.find((a) => a.key === k)?.label] : []))].join(' ').toLowerCase();
    return item;
  });
  const listed = items.filter((i) => !i.unlisted && i.quality.listed && !cats.all.get(i.category.slug)?.hidden && (i.quality.hasPhoto || settings.policy.showWithoutPhoto));
  const counts = new Map();
  for (const i of listed) counts.set(i.category.slug, (counts.get(i.category.slug) || 0) + 1);
  const publicCategories = [...cats.all.values()].filter((c) => !c.hidden && counts.get(c.slug))
    .map((c) => ({ slug: c.slug, name: c.name, count: counts.get(c.slug) }))
    .sort((a, b) => (b.slug === 'wedding-cards') - (a.slug === 'wedding-cards') || (a.slug === OTHER.slug) - (b.slug === OTHER.slug) || a.name.localeCompare(b.name));
  const byUuid = new Map(items.map((i) => [i.productUuid, i]));
  const byShort = new Map();
  for (const i of items) if (!byShort.has(shortId(i.productUuid))) byShort.set(shortId(i.productUuid), i);
  const byMisSlug = new Map(items.filter((i) => i.misSlug).map((i) => [i.misSlug, i]));
  const designsOf = new Map();
  for (const i of listed) if (i.baseUuid) designsOf.set(i.baseUuid, [...(designsOf.get(i.baseUuid) || []), i]);
  // An item with designs stays reachable by its address only; the lists hold its designs.
  return { items: items.filter((i) => !i.unlisted), listed, categories: publicCategories, byUuid, byShort, byMisSlug, designsOf, misCategoryOf: (id) => cats.of(id) };
}

/** A product from any address it ever had: new slug, MIS slug or product UUID. */
export function findProduct(view, id) {
  const key = String(id ?? '').toLowerCase();
  if (!/^[a-z0-9-]{1,140}$/.test(key)) return null;
  const item = view.byUuid.get(key) || view.byMisSlug.get(key) || view.byShort.get(/(?:^|-)([0-9a-f]{8})$/.exec(key)?.[1]) || null;
  // An item whose designs are now products opens at its first design.
  return (item?.unlisted && view.designsOf.get(item.productUuid)?.[0]) || item;
}
/** May this product's page be opened? Hidden and draft items may not. */
export const isOpen = (item) => Boolean(item) && !['hidden', 'draft', 'ready'].includes(item.quality.state) && !isPlaceholderName(item.misTitle);

// ---- searching and filtering ---------------------------------------------------
export const SORTS = Object.freeze({
  recommended: 'Recommended', price_low: 'Price: low to high', price_high: 'Price: high to low', newest: 'Newest', popular: 'Most viewed', best: 'Most ordered',
});
const many = (value) => [...new Set((Array.isArray(value) ? value : [value]).flatMap((v) => String(v ?? '').split(',')).map((v) => cleanText(v, 40).toLowerCase()).filter(Boolean))].slice(0, 12);
const amount = (value) => { const n = Number(value); return value !== '' && value != null && Number.isFinite(n) && n >= 0 && n <= 1e7 ? n : null; };

/** URL query to a clean filter. Anything unknown is ignored, never an error. */
export function parseQuery(query = {}) {
  const out = {
    category: slugify(query.category), q: cleanText(query.q, 80), min: amount(query.min), max: amount(query.max), qty: amount(query.qty),
    sort: Object.hasOwn(SORTS, query.sort) ? query.sort : 'recommended', page: Math.min(500, Math.max(1, parseInt(query.page, 10) || 1)), attrs: {},
    photos: query.photos === '1',
  };
  for (const key of FILTER_KEYS) { const values = many(query[key]); if (values.length) out.attrs[key] = values; }
  return out;
}

const has = (item, key, values) => {
  const v = item.attributes[key];
  if (v === undefined) return false;
  if (key === 'productionDays') return values.some((x) => v <= Number(x));
  if (Array.isArray(v)) return v.some((x) => values.includes(x.toLowerCase()));
  return v === true ? values.includes('1') || values.includes('yes') : values.includes(String(v));
};
function searchTest(q) {
  const raw = q.toLowerCase();
  // "M508", "m-508", "sk m 508" and "508" all mean the card with that number.
  const code = /^(?:sk\s*)?\(?([a-z]{0,3})\)?[\s-]*(\d{3,5})$/.exec(raw);
  if (code) return (i) => i.code === code[2] && (!code[1] || i.brand.toLowerCase() === code[1]);
  const words = raw.split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean);
  return (i) => words.every((w) => i.text.includes(w) || (w.length > 3 && w.endsWith('s') && i.text.includes(w.slice(0, -1))));
}

export function filterItems(items, query, skip = '') {
  const match = query.q ? searchTest(query.q) : null;
  return items.filter((i) => (!query.category || skip === 'category' || i.category.slug === query.category)
    && (!match || match(i))
    && (skip === 'price' || ((query.min == null || (i.price != null && i.price >= query.min)) && (query.max == null || (i.price != null && i.price < query.max))))
    && (!query.qty || i.minQty <= query.qty) && (!query.photos || i.quality.hasPhoto)
    && Object.entries(query.attrs).every(([key, values]) => key === skip || has(i, key, values)));
}

const priceOr = (i, n) => (i.price == null ? n : i.price);
const COMPARE = {
  recommended: (a, b) => (b.featured - a.featured) || (b.quality.prominent - a.quality.prominent) || (b.sortOrder - a.sortOrder)
    || ((b.price != null) - (a.price != null)) || (b.orders - a.orders) || (b.views - a.views) || 0,
  price_low: (a, b) => priceOr(a, Infinity) - priceOr(b, Infinity) || 0,
  price_high: (a, b) => priceOr(b, -1) - priceOr(a, -1),
  newest: (a, b) => (b.addedAt || 0) - (a.addedAt || 0),
  popular: (a, b) => b.views - a.views,
  best: (a, b) => b.orders - a.orders,
};
export const sortItems = (items, sort) => [...items].sort((a, b) => {
  const n = COMPARE[sort](a, b);
  return Number.isNaN(n) || !n ? naturalCode(a).localeCompare(naturalCode(b)) : n;
});

/** Sorting by views, orders or date is offered only when there is something to sort by. */
export function availableSorts(items) {
  const some = (fn) => items.filter(fn).length >= 4;
  return Object.entries(SORTS).filter(([k]) => ({ newest: some((i) => i.addedAt), popular: some((i) => i.views > 0), best: some((i) => i.orders > 0) }[k] ?? true))
    .map(([key, label]) => ({ key, label }));
}

/** Filter choices with how many products each would leave. */
export function facetsFor(listed, query) {
  const out = [];
  for (const def of ATTRIBUTES.filter((a) => a.filter)) {
    const counts = new Map();
    for (const i of filterItems(listed, query, def.key)) {
      const v = i.attributes[def.key];
      if (v === undefined || v === false) continue;
      for (const x of Array.isArray(v) ? v : [v]) {
        const value = v === true ? '1' : String(x).toLowerCase(), label = v === true ? def.label : String(x);
        const row = counts.get(value) || { value, label, count: 0 };
        row.count += 1; counts.set(value, row);
      }
    }
    if (def.key === 'productionDays') {
      const days = [3, 7, 15].map((d) => ({ value: String(d), label: `Within ${d} days`, count: filterItems(listed, query, def.key).filter((i) => i.attributes.productionDays <= d).length })).filter((r) => r.count);
      if (days.length) out.push({ key: def.key, label: def.label, type: 'one', options: days });
      continue;
    }
    if (counts.size) {
      out.push({ key: def.key, label: def.label, type: def.type === 'flag' ? 'flag' : 'many',
        options: [...counts.values()].sort((a, b) => (def.type === 'number' ? a.value - b.value : b.count - a.count || a.label.localeCompare(b.label))).slice(0, 20) });
    }
  }
  return out;
}

/** What a product looks like in a list. */
export function cardOf(i) {
  return {
    id: i.productUuid, url: i.url, name: i.name, code: i.codeLabel, kind: i.kind, image: i.images[0] ? { url: i.images[0].url, alt: i.images[0].alt } : null, photos: i.images.length,
    price: i.price, unit: i.pricing?.pricingType === 'per_sqft' || i.pricing?.mode === 'sqft' ? 'sq ft' : i.kind === 'wedding_card' ? 'card' : i.pricing?.startingQty ? `${i.pricing.startingQty} pcs` : 'piece',
    minQty: i.minQty, badge: i.badge, category: i.category, availability: i.availability, tags: Object.entries(i.attributes).flatMap(([k, v]) => (k === 'style' || k === 'tradition' ? v : [])).slice(0, 3),
  };
}

export function catalogueQuery(view, rawQuery, { limit = PAGE_SIZE } = {}) {
  const query = parseQuery(rawQuery);
  const found = sortItems(filterItems(view.listed, query), query.sort);
  const pages = Math.max(1, Math.ceil(found.length / limit)), page = Math.min(query.page, pages);
  const prices = filterItems(view.listed, query, 'price').map((i) => i.price).filter((p) => p != null);
  return {
    query: { ...query, page }, total: found.length, page, pages, limit, items: found.slice((page - 1) * limit, page * limit).map(cardOf),
    withPhoto: found.filter((i) => i.quality.hasPhoto).length, categories: view.categories, category: view.categories.find((c) => c.slug === query.category) || null,
    facets: facetsFor(view.listed, query), sorts: availableSorts(view.listed),
    priceRange: prices.length ? { min: Math.floor(Math.min(...prices)), max: Math.ceil(Math.max(...prices)) } : null,
  };
}

export const countMatching = (view, filter) => filterItems(view.listed, parseQuery(filter)).length;

const shared = (a, b) => ['style', 'tradition', 'colour', 'material', 'tier'].reduce((n, k) => n + (a.attributes[k] || []).filter((v) => (b.attributes[k] || []).includes(v)).length, 0);
/** Similar looks, then similar price. Photo-less items never crowd out photographed ones. */
export function relatedItems(view, item, limit = 8) {
  const pool = view.listed.filter((i) => i.productUuid !== item.productUuid && i.category.slug === item.category.slug && !(item.baseUuid && i.baseUuid === item.baseUuid));
  const similar = pool.map((i) => ({ i, n: shared(item, i) * 4 + (i.quality.hasPhoto ? 3 : 0) + (i.brand === item.brand ? 1 : 0) }))
    .sort((a, b) => b.n - a.n || Math.abs(Number(a.i.code) - Number(item.code)) - Math.abs(Number(b.i.code) - Number(item.code)) || naturalCode(a.i).localeCompare(naturalCode(b.i))).slice(0, limit).map((r) => r.i);
  const taken = new Set(similar.map((i) => i.productUuid));
  const budget = item.price == null ? [] : pool.filter((i) => i.price != null && !taken.has(i.productUuid) && Math.abs(i.price - item.price) <= Math.max(2, item.price * 0.2))
    .sort((a, b) => (b.quality.hasPhoto - a.quality.hasPhoto) || Math.abs(a.price - item.price) - Math.abs(b.price - item.price)).slice(0, limit);
  return { similar: similar.map(cardOf), budget: budget.map(cardOf) };
}

export function productDetail(view, item) {
  return {
    ...cardOf(item), slug: item.slug, pageUrl: item.pageUrl, images: item.images, description: item.description, specs: describeAttributes(item.attributes), attributes: item.attributes,
    pricing: item.pricing, priceHeld: item.priceHeld, videoUrl: item.videoUrl, inclusions: item.inclusions, exclusions: item.exclusions, faqs: item.faqs, customisation: item.customisation,
    deliveryNote: item.deliveryNote, seo: item.seo, ...relatedItems(view, item),
    baseTitle: item.baseTitle || '', designs: (item.baseUuid ? view.designsOf.get(item.baseUuid) || [] : []).filter((i) => i.productUuid !== item.productUuid).map(cardOf),
  };
}
