// Product form (sections A–F) state helpers. Pure functions, unit-tested.
// The server validates everything again (IDBackend/utils/productForm.js).

export const PRODUCT_TYPES = [['physical', 'Physical (printed and delivered)'], ['digital', 'Digital (file delivered)'], ['hybrid', 'Hybrid (print and digital)']];
export const RENDERERS = [['print', 'Printing product (cards, signs, awards…)'], ['calendar', 'Calendar'], ['wedding-pdf', 'Wedding PDF'], ['einvite', 'E-Invite']];
export const DISPLAY_KINDS = [['thumbnail', 'Catalogue thumbnail'], ['photo', 'Real product photo'], ['mockup', 'Product mockup'], ['sample', 'Finished artwork sample'], ['video', 'Product video']];
export const TEMPLATE_ROLES = [['blank', 'Blank artwork'], ['front', 'Front-side design'], ['back', 'Back-side design'], ['page', 'Design page'], ['png', 'Transparent PNG'], ['svg', 'SVG element'], ['background', 'Background image'], ['decorative', 'Decorative element'], ['logo', 'Logo'], ['layers', 'Layer definition / reference']];
export const UNITS = ['mm', 'cm', 'in'];
export const DIGITAL_FORMATS = [['pdf', 'PDF'], ['png', 'PNG'], ['jpg', 'JPG'], ['mp4', 'MP4 video']];
export const DELIVERY_METHODS = [['pickup', 'Pick up from shop'], ['courier', 'Courier'], ['whatsapp', 'WhatsApp'], ['digital', 'Digital download / link']];
export const STATUSES = [['draft', 'Draft (not on the website)'], ['published', 'Published (visible to customers)'], ['hidden', 'Hidden (kept, not shown)']];
export const BADGES = ['', 'NEW', 'POPULAR', 'HOT', 'HOT DEAL'];
export const SECTIONS = [
  ['basic', 'A', 'Basic details'],
  ['display', 'B', 'Display media'],
  ['template', 'C', 'Template media'],
  ['design', 'D', 'Design configuration'],
  ['production', 'E', 'Production'],
  ['seo', 'SEO', 'Search & URL'],
  ['publish', 'F', 'Save & publish'],
];

export function emptyForm() {
  return {
    id: null, productUuid: null, revision: 0, status: 'draft', masterRevision: 0, variantCount: 0,
    basic: { title: '', sku: '', description: '', category: '', subcategory: '', religions: '', productType: 'physical', renderer: 'print', size: '', material: '', customizationDetails: '', badge: '', price: '', quantityPricing: [] },
    displayMedia: { items: [], youtubeUrl: '', instagramUrl: '' },
    templateMedia: [],
    design: { unit: 'in', width: '', height: '', pages: 1 },
    production: { unit: 'mm', printWidth: '', printHeight: '', dpi: 300, bleed: 3, safeMargin: 5, paperSize: '', paperMaterial: '', duplex: 'single', digitalFormats: [], deliveryMethods: ['pickup', 'whatsapp'] },
    seo: { seoTitle: '', seoDescription: '', seoKeywords: '', slug: '', searchIndexable: true },
  };
}

const blank = v => (v === null || v === undefined ? '' : v);

/** Server view -> editable form state. */
export function fromView(view) {
  const f = emptyForm();
  return {
    ...f,
    id: view.id, productUuid: view.productUuid, revision: view.revision, status: view.status,
    masterRevision: view.masterRevision, variantCount: view.variantCount,
    basic: { ...f.basic, ...view.basic, price: blank(view.basic.price), quantityPricing: (view.basic.quantityPricing ?? []).map(t => ({ minQty: blank(t.minQty), maxQty: blank(t.maxQty), price: blank(t.price) })) },
    displayMedia: { items: view.displayMedia.items.map(i => ({ ...i })), youtubeUrl: view.displayMedia.youtubeUrl ?? '', instagramUrl: view.displayMedia.instagramUrl ?? '' },
    templateMedia: view.templateMedia.map(t => ({ ...t })),
    design: { unit: view.design.unit, width: blank(view.design.width), height: blank(view.design.height), pages: view.design.pages ?? 1 },
    production: { ...f.production, ...view.production, printWidth: blank(view.production.printWidth), printHeight: blank(view.production.printHeight) },
    seo: { ...view.seo },
  };
}

const num = v => (v === '' || v === null || v === undefined ? undefined : Number(v));

/** Form state -> request body for POST/PUT /api/platform/catalogue/products. */
export function toPayload(form, status = form.status) {
  const b = form.basic;
  return {
    ...(form.id ? { expectedRevision: form.revision } : {}),
    basic: {
      title: b.title, sku: b.sku, description: b.description, category: b.category, subcategory: b.subcategory,
      religions: b.religions, productType: b.productType, renderer: b.renderer, size: b.size, material: b.material,
      customizationDetails: b.customizationDetails, badge: b.badge, price: num(b.price) ?? 0,
      quantityPricing: b.quantityPricing
        .filter(t => String(t.minQty).trim() !== '' || String(t.price).trim() !== '')
        .map(t => ({ minQty: num(t.minQty), ...(num(t.maxQty) === undefined ? {} : { maxQty: num(t.maxQty) }), price: num(t.price) })),
    },
    displayMedia: {
      items: form.displayMedia.items.map(i => ({ ...(i.assetUuid ? { assetUuid: i.assetUuid } : { legacyUrl: i.legacyUrl }), kind: i.kind, alt: i.alt ?? '' })),
      youtubeUrl: form.displayMedia.youtubeUrl, instagramUrl: form.displayMedia.instagramUrl,
    },
    templateMedia: form.templateMedia.map(t => ({ assetUuid: t.assetUuid, role: t.role, ...(t.role === 'page' ? { page: Number(t.page) || 1 } : {}) })),
    design: { unit: form.design.unit, width: num(form.design.width) ?? null, height: num(form.design.height) ?? null, pages: Number(form.design.pages) || 1 },
    production: {
      ...form.production,
      printWidth: num(form.production.printWidth) ?? null, printHeight: num(form.production.printHeight) ?? null,
      dpi: Number(form.production.dpi), bleed: Number(form.production.bleed) || 0, safeMargin: Number(form.production.safeMargin) || 0,
    },
    seo: { ...form.seo },
    status,
  };
}

/** Problems shown next to the save buttons; the server has the final say. */
export function formProblems(form, { publishing = false } = {}) {
  const out = [];
  const b = form.basic;
  if (!b.title.trim()) out.push(['basic', 'Add the product name.']);
  if (!b.category) out.push(['basic', 'Choose a category.']);
  if (b.sku && !/^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/.test(b.sku.trim())) out.push(['basic', 'The product code may use letters, numbers, hyphens and underscores.']);
  const tiers = b.quantityPricing.filter(t => String(t.minQty).trim() !== '' || String(t.price).trim() !== '');
  if (tiers.some(t => !(Number(t.minQty) >= 1) || !(Number(t.price) > 0))) out.push(['basic', 'Each price slab needs a minimum quantity and a price.']);
  const sorted = [...tiers].sort((x, y) => Number(x.minQty) - Number(y.minQty));
  if (sorted.some((t, i) => i > 0 && (sorted[i - 1].maxQty === '' || Number(sorted[i - 1].maxQty) >= Number(t.minQty)))) out.push(['basic', 'Price slabs must not overlap (give each slab except the last a maximum).']);
  if (form.displayMedia.items.filter(i => i.kind === 'thumbnail').length > 1) out.push(['display', 'Choose only one catalogue thumbnail.']);
  if (b.productType !== 'physical' && !form.production.digitalFormats.length) out.push(['production', 'Choose a digital output format.']);
  if ((form.design.width === '') !== (form.design.height === '')) out.push(['design', 'Give both design width and height.']);
  if ((form.production.printWidth === '') !== (form.production.printHeight === '')) out.push(['production', 'Give both print width and height.']);
  if (form.seo.slug && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(form.seo.slug)) out.push(['seo', 'The URL slug may use lowercase letters, numbers and single hyphens.']);
  if (publishing) {
    if (!b.description.trim()) out.push(['basic', 'Add a description before publishing.']);
    if (!catalogueImageCount(form.displayMedia.items)) out.push(['display', 'Add a product photo, mockup or sample before publishing (template images are never used as covers).']);
    if (b.productType !== 'digital' && !(Number(b.price) > 0) && !tiers.length) out.push(['basic', 'Add a price or quantity price slabs before publishing.']);
  }
  return out;
}

export function catalogueImageCount(items) {
  return Math.min(4, items.filter(i => i.kind !== 'video').length);
}

/** Which display items the storefront will show, in order (thumbnail, photos, mockups, samples). */
export function catalogueOrder(items) {
  const rank = { thumbnail: 0, photo: 1, mockup: 2, sample: 3 };
  return items.map((item, index) => ({ item, index })).filter(({ item }) => item.kind !== 'video')
    .sort((a, b) => rank[a.item.kind] - rank[b.item.kind] || a.index - b.index).slice(0, 4).map(({ item }) => item);
}

/** Lowest unit price the storefront shows ("from ₹…"). */
export function fromPrice(form) {
  const tiers = form.basic.quantityPricing.map(t => Number(t.price)).filter(p => p > 0);
  return tiers.length ? Math.min(...tiers) : Number(form.basic.price) || 0;
}

export function slugify(text) {
  return String(text).toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80).replace(/-+$/, '');
}

const UNIT_PER_IN = { mm: 25.4, cm: 2.54, in: 1 };
export function convert(value, from, to) {
  return Math.round((Number(value) / UNIT_PER_IN[from]) * UNIT_PER_IN[to] * 1000) / 1000;
}

/**
 * Starting document for the product's SK Design Studio template: the design
 * size and pages from section D (else the print size from section E), bleed and
 * safe margin from section E, and section C artwork as page backgrounds.
 * Returns null when no size is known yet.
 */
export function templateDocument(form) {
  let unit = form.design.unit, width = Number(form.design.width), height = Number(form.design.height);
  if (!(width > 0 && height > 0)) {
    unit = form.production.unit; width = Number(form.production.printWidth); height = Number(form.production.printHeight);
  }
  if (!(width > 0 && height > 0)) return null;
  const pages = Math.max(1, Math.min(48, Number(form.design.pages) || 1));
  const p = form.production;
  const round = v => Math.round(v * 1000) / 1000;
  const edge = Math.min(width, height) / 4;
  const bleed = Math.min(edge, round(convert(Number(p.bleed) || 0, p.unit, unit)));
  const safe = Math.min(edge, round(convert(Number(p.safeMargin) || 0, p.unit, unit)));
  const byRole = role => form.templateMedia.filter(t => t.role === role);
  const pageArt = i => byRole('page').find(t => Number(t.page) === i + 1)
    ?? (i === 0 ? byRole('front')[0] : null)
    ?? (i === 1 ? byRole('back')[0] : null)
    ?? byRole('blank')[0] ?? byRole('background')[0] ?? null;
  return {
    schemaVersion: 1, unit, width: round(width), height: round(height), dpi: Number(p.dpi) || 300, bleed, safeMargin: safe, fonts: [],
    pages: Array.from({ length: pages }, (_, i) => {
      const art = pageArt(i);
      return {
        id: 'p_' + (i + 1) + '_' + Math.random().toString(36).slice(2, 8),
        name: pages === 2 ? (i ? 'Back' : 'Front') : 'Page ' + (i + 1),
        side: i % 2 ? 'back' : 'front',
        background: { color: '#ffffff', locked: true, ...(art ? { assetUuid: art.assetUuid } : {}) },
        layers: [],
      };
    }),
  };
}

/** Summary of a template document for section D (read-only). */
export function templateSummary(doc) {
  const out = { pages: doc.pages.length, size: doc.width + ' × ' + doc.height + ' ' + doc.unit, textFields: 0, photoFields: 0, locked: 0, layers: 0, fonts: new Set(), colours: new Set() };
  const walk = layers => layers.forEach(l => {
    out.layers += 1;
    if (l.locked) out.locked += 1;
    const c = l.customer;
    if (c?.editable) {
      if (l.type === 'text' && c.fields?.includes('text')) out.textFields += 1;
      if (l.type === 'image' && c.fields?.includes('image')) out.photoFields += 1;
      (c.fonts ?? []).forEach(f => out.fonts.add(f));
      (c.colors ?? []).forEach(x => out.colours.add(x));
    }
    if (l.type === 'group') walk(l.children ?? []);
  });
  doc.pages.forEach(p => walk(p.layers ?? []));
  return { ...out, fonts: [...out.fonts], colours: [...out.colours] };
}
