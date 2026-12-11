// The one product form (sections A–F) used for every product type: printing
// products, calendars, Wedding PDFs and E-Invites. Pure validation only; the
// route resolves media and categories from the database.

export class ProductFormError extends Error {}
const fail = message => { throw new ProductFormError(message); };

export const PRODUCT_TYPES = Object.freeze(['physical', 'digital', 'hybrid']);
export const RENDERERS = Object.freeze(['print', 'calendar', 'wedding-pdf', 'einvite']);
export const STATUSES = Object.freeze(['draft', 'published', 'hidden']);
export const DISPLAY_KINDS = Object.freeze(['thumbnail', 'photo', 'mockup', 'sample', 'video']);
export const TEMPLATE_ROLES = Object.freeze(['blank', 'front', 'back', 'page', 'png', 'svg', 'background', 'decorative', 'logo', 'layers']);
export const UNITS = Object.freeze(['mm', 'cm', 'in']);
export const DIGITAL_FORMATS = Object.freeze(['pdf', 'png', 'jpg', 'mp4']);
export const DELIVERY_METHODS = Object.freeze(['pickup', 'courier', 'whatsapp', 'digital']);
export const MAX_DISPLAY_MEDIA = 12;
export const MAX_TEMPLATE_MEDIA = 40;
export const CATALOGUE_IMAGE_LIMIT = 4; // the storefront shows up to four images

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const OBJECT_ID = /^[a-f0-9]{24}$/i;
const SKU = /^[A-Z0-9][A-Z0-9_-]{0,39}$/;
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);
function only(value, keys, label) {
  if (!isObject(value)) fail(label + ' is missing.');
  const extra = Object.keys(value).filter(k => !keys.includes(k));
  if (extra.length) fail(label + ' has unsupported fields: ' + extra.join(', ') + '.');
}
function text(value, max, label, { required = false } = {}) {
  if (value === undefined || value === null) value = '';
  if (typeof value !== 'string') fail(label + ' must be text.');
  const clean = value.replace(/\r\n/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim();
  if (required && !clean) fail(label + ' is required.');
  if (clean.length > max) fail(label + ' must be at most ' + max + ' characters.');
  return clean;
}
function oneOf(value, list, label, fallback) {
  if ((value === undefined || value === '') && fallback !== undefined) return fallback;
  if (!list.includes(value)) fail('Choose a valid ' + label + '.');
  return value;
}
function number(value, { min, max, label, integer = false, optional = false }) {
  if (optional && (value === undefined || value === null || value === '')) return null;
  const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  if (typeof n !== 'number' || !Number.isFinite(n) || n < min || n > max || (integer && !Number.isSafeInteger(n))) {
    fail(label + ' must be ' + (integer ? 'a whole number' : 'a number') + ' from ' + min + ' to ' + max + '.');
  }
  return integer ? n : Math.round(n * 1000) / 1000;
}
function list(value, allowed, label) {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.some(v => !allowed.includes(v))) fail('Choose valid ' + label + '.');
  return [...new Set(value)];
}
function url(value, label, hosts) {
  const clean = text(value, 500, label);
  if (!clean) return '';
  let parsed;
  try { parsed = new URL(clean); } catch { fail(label + ' must be a full https link.'); }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password) fail(label + ' must be a full https link.');
  if (hosts && !hosts.some(h => parsed.hostname === h || parsed.hostname.endsWith('.' + h))) fail(label + ' must be a ' + hosts[0] + ' link.');
  return parsed.href;
}

/** Quantity slabs in rupees, sorted and non-overlapping. */
export function parseQuantityPricing(rows) {
  if (rows === undefined) return [];
  if (!Array.isArray(rows) || rows.length > 24) fail('Use up to 24 quantity price slabs.');
  const tiers = rows.map(row => {
    only(row, ['minQty', 'maxQty', 'price'], 'Price slab');
    const minQty = number(row.minQty, { min: 1, max: 100000, label: 'Minimum quantity', integer: true });
    const maxQty = number(row.maxQty, { min: minQty, max: 100000, label: 'Maximum quantity', integer: true, optional: true });
    const price = number(row.price, { min: 0.01, max: 1000000, label: 'Unit price' });
    return { minQty, ...(maxQty === null ? {} : { maxQty }), price };
  }).sort((a, b) => a.minQty - b.minQty);
  tiers.forEach((t, i) => {
    if (i > 0 && (tiers[i - 1].maxQty === undefined || tiers[i - 1].maxQty >= t.minQty)) fail('Price slabs must not overlap.');
  });
  return tiers;
}

function displayItem(row) {
  only(row, ['assetUuid', 'legacyUrl', 'kind', 'alt'], 'Display media item');
  const kind = oneOf(row.kind, DISPLAY_KINDS, 'display media type');
  const alt = text(row.alt, 160, 'Image description');
  if (row.assetUuid !== undefined) {
    if (typeof row.assetUuid !== 'string' || !UUID.test(row.assetUuid)) fail('A display media item is invalid.');
    return { assetUuid: row.assetUuid.toLowerCase(), kind, alt };
  }
  // Images saved before the media library existed have only a URL.
  if (kind === 'video') fail('Add videos from the media library.');
  return { legacyUrl: url(row.legacyUrl, 'Existing image', ['res.cloudinary.com']), kind, alt };
}

function templateItem(row) {
  only(row, ['assetUuid', 'role', 'page'], 'Template media item');
  if (typeof row.assetUuid !== 'string' || !UUID.test(row.assetUuid)) fail('A template media item is invalid.');
  const role = oneOf(row.role, TEMPLATE_ROLES, 'template media role');
  const page = role === 'page' ? number(row.page ?? 1, { min: 1, max: 200, label: 'Page number', integer: true }) : null;
  return { assetUuid: row.assetUuid.toLowerCase(), role, ...(page ? { page } : {}) };
}

/**
 * Validate the whole form. When editing, `expectedRevision` is the form
 * revision the editor loaded, so two people cannot overwrite each other.
 */
export function parseProductForm(body, { editing = false } = {}) {
  only(body, ['expectedRevision', 'basic', 'displayMedia', 'templateMedia', 'design', 'production', 'seo', 'status'], 'Product');
  const expectedRevision = editing
    ? number(body.expectedRevision, { min: 0, max: Number.MAX_SAFE_INTEGER - 1, label: 'Revision', integer: true })
    : null;

  // Section A
  const a = body.basic;
  only(a, ['title', 'sku', 'description', 'category', 'subcategory', 'religions', 'productType', 'renderer', 'size', 'material', 'customizationDetails', 'badge', 'quantityPricing', 'price'], 'Basic details');
  const sku = text(a.sku, 40, 'Product code').toUpperCase();
  if (sku && !SKU.test(sku)) fail('Product code may use letters, numbers, hyphens and underscores only.');
  const category = text(a.category, 64, 'Category', { required: true });
  const subcategory = text(a.subcategory, 64, 'Subcategory');
  if (!OBJECT_ID.test(category)) fail('Choose a category.');
  if (subcategory && !OBJECT_ID.test(subcategory)) fail('Choose a valid subcategory.');
  const quantityPricing = parseQuantityPricing(a.quantityPricing);
  const basePrice = number(a.price ?? 0, { min: 0, max: 1000000, label: 'Price' });
  const basic = {
    title: text(a.title, 140, 'Product name', { required: true }),
    sku,
    description: text(a.description, 5000, 'Description'),
    category,
    subcategory,
    religions: text(a.religions, 64, 'Religion'),
    productType: oneOf(a.productType, PRODUCT_TYPES, 'product type', 'physical'),
    renderer: oneOf(a.renderer, RENDERERS, 'product renderer', 'print'),
    size: text(a.size, 120, 'Size'),
    material: text(a.material, 160, 'Material'),
    customizationDetails: text(a.customizationDetails, 1000, 'Customisation details'),
    badge: oneOf(a.badge ?? '', ['', 'NEW', 'POPULAR', 'HOT', 'HOT DEAL'], 'badge'),
    quantityPricing,
    // The storefront "from" price: the lowest slab, else the base price.
    price: quantityPricing.length ? Math.min(...quantityPricing.map(t => t.price)) : basePrice,
  };

  // Section B
  const rawDisplay = body.displayMedia ?? { items: [] };
  only(rawDisplay, ['items', 'youtubeUrl', 'instagramUrl'], 'Display media');
  if (!Array.isArray(rawDisplay.items) || rawDisplay.items.length > MAX_DISPLAY_MEDIA) fail('Use up to ' + MAX_DISPLAY_MEDIA + ' display media items.');
  const displayItems = rawDisplay.items.map(displayItem);
  const seen = new Set();
  for (const item of displayItems) {
    const key = item.assetUuid ?? item.legacyUrl;
    if (seen.has(key)) fail('Each display media item can be added once.');
    seen.add(key);
  }
  if (displayItems.filter(i => i.kind === 'thumbnail').length > 1) fail('Choose one catalogue thumbnail.');
  const displayMedia = {
    items: displayItems,
    youtubeUrl: url(rawDisplay.youtubeUrl, 'YouTube link', ['youtube.com', 'youtu.be']),
    instagramUrl: url(rawDisplay.instagramUrl, 'Instagram link', ['instagram.com']),
  };

  // Section C
  const rawTemplate = body.templateMedia ?? [];
  if (!Array.isArray(rawTemplate) || rawTemplate.length > MAX_TEMPLATE_MEDIA) fail('Use up to ' + MAX_TEMPLATE_MEDIA + ' template media items.');
  const templateMedia = rawTemplate.map(templateItem);
  const tSeen = new Set();
  for (const t of templateMedia) {
    const key = t.assetUuid + ':' + t.role + ':' + (t.page ?? '');
    if (tSeen.has(key)) fail('Each template media item can be added once per role.');
    tSeen.add(key);
  }

  // Section D: the canvas the template is created with. Layer permissions,
  // fonts and colours are set per layer in SK Design Studio.
  const d = body.design ?? {};
  only(d, ['unit', 'width', 'height', 'pages'], 'Design configuration');
  const designUnit = oneOf(d.unit, UNITS, 'design unit', 'in');
  const maxSide = { mm: 5000, cm: 500, in: 200 }[designUnit];
  const design = {
    unit: designUnit,
    width: number(d.width, { min: 0.1, max: maxSide, label: 'Design width', optional: true }),
    height: number(d.height, { min: 0.1, max: maxSide, label: 'Design height', optional: true }),
    pages: number(d.pages ?? 1, { min: 1, max: 48, label: 'Number of pages', integer: true }),
  };
  if ((design.width === null) !== (design.height === null)) fail('Give both design width and height, or neither.');

  // Section E
  const p = body.production ?? {};
  only(p, ['unit', 'printWidth', 'printHeight', 'dpi', 'bleed', 'safeMargin', 'paperSize', 'paperMaterial', 'duplex', 'digitalFormats', 'deliveryMethods'], 'Production configuration');
  const unit = oneOf(p.unit, UNITS, 'production unit', 'mm');
  const side = { mm: 5000, cm: 500, in: 200 }[unit];
  const edge = { mm: 50, cm: 5, in: 2 }[unit];
  const production = {
    unit,
    printWidth: number(p.printWidth, { min: 0.1, max: side, label: 'Print width', optional: true }),
    printHeight: number(p.printHeight, { min: 0.1, max: side, label: 'Print height', optional: true }),
    dpi: number(p.dpi ?? 300, { min: 72, max: 1200, label: 'DPI', integer: true }),
    bleed: number(p.bleed ?? 0, { min: 0, max: edge, label: 'Bleed' }),
    safeMargin: number(p.safeMargin ?? 0, { min: 0, max: edge * 2, label: 'Safe margin' }),
    paperSize: text(p.paperSize, 60, 'Paper size'),
    paperMaterial: text(p.paperMaterial, 120, 'Paper material'),
    duplex: oneOf(p.duplex, ['single', 'double'], 'printing sides', 'single'),
    digitalFormats: list(p.digitalFormats, DIGITAL_FORMATS, 'digital output formats'),
    deliveryMethods: list(p.deliveryMethods, DELIVERY_METHODS, 'delivery methods'),
  };
  if ((production.printWidth === null) !== (production.printHeight === null)) fail('Give both print width and height, or neither.');
  if (basic.productType !== 'physical' && !production.digitalFormats.length) fail('Choose at least one digital output format for a digital or hybrid product.');
  if (basic.productType === 'digital') production.deliveryMethods = production.deliveryMethods.filter(m => m === 'digital' || m === 'whatsapp');

  // SEO
  const s = body.seo ?? {};
  only(s, ['seoTitle', 'seoDescription', 'seoKeywords', 'slug', 'searchIndexable'], 'SEO');
  const slug = text(s.slug, 90, 'URL slug').toLowerCase();
  if (slug && !SLUG.test(slug)) fail('The URL slug may use lowercase letters, numbers and single hyphens.');
  if (s.searchIndexable !== undefined && typeof s.searchIndexable !== 'boolean') fail('Search indexing must be on or off.');
  const seo = {
    seoTitle: text(s.seoTitle, 70, 'SEO title'),
    seoDescription: text(s.seoDescription, 170, 'SEO description'),
    seoKeywords: text(s.seoKeywords, 300, 'SEO keywords'),
    slug,
    searchIndexable: s.searchIndexable ?? true,
  };

  // Section F
  const status = oneOf(body.status, STATUSES, 'status', 'draft');
  return { expectedRevision, basic, displayMedia, templateMedia, design, production, seo, status };
}

/** Problems that block publishing (a draft may be incomplete). */
export function publishProblems(form, { displayImages }) {
  const problems = [];
  if (!form.basic.description) problems.push('Add a description.');
  if (!displayImages) problems.push('Add at least one product photo, mockup or sample image (template images are not used as covers).');
  if (form.basic.productType !== 'digital' && !form.basic.price && !form.basic.quantityPricing.length) problems.push('Add a price or quantity price slabs.');
  return problems;
}

/** Storefront images: thumbnail first, then photos, mockups and samples. Never videos or template media. */
export function catalogueImages(items, urlOf) {
  const order = { thumbnail: 0, photo: 1, mockup: 2, sample: 3 };
  return items
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => item.kind !== 'video')
    .sort((x, y) => order[x.item.kind] - order[y.item.kind] || x.index - y.index)
    .map(({ item }) => urlOf(item))
    .filter(Boolean)
    .slice(0, CATALOGUE_IMAGE_LIMIT);
}

export function statusFlags(status) {
  return { active: status !== 'hidden', published: status === 'published' };
}
export function statusOf(listing) {
  if (listing?.active === false) return 'hidden';
  return listing?.published === false ? 'draft' : 'published';
}
