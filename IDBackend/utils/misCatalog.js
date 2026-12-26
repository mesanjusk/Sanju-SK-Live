// Customer-safe catalogue and pricing built from live MIS Both data.
//
// Reads existing MIS masters (Itemgroup, Items, RateCard, the Wedding Card
// item) through utils/misReadOnly.js and never writes to them. Every value that leaves this module is
// built field by field from an allow-list, so supplier cost, the price cipher,
// markup, discount settings, vendors, BOM, stock and internal notes cannot be
// returned by accident.

import crypto from 'node:crypto';
import { v5 as uuidv5 } from 'uuid';
import { computeRateCardAmount, computeGst } from './misPricing/rateCardPricing.js';
import { calculateWeddingQuote, roundMoney } from './misPricing/weddingCardPricing.js';
import { optionsForItem, priceOptions } from './misPricing/optionPricing.js';
import { choicesFor, quote as quoteTable } from './misPricing/priceTablePricing.js';

// Fixed namespace so the same MIS record always gets the same product UUID.
const PRODUCT_NAMESPACE = '6f1c2a5e-9d3b-5c7a-8e41-2b9d0c7f3a10';
const HIDDEN_GROUP_TYPES = new Set(['raw_materials', 'consumables', 'outsourced_work']);
const SIZE_UNITS = Object.freeze({ ft: 1, in: 1 / 12, cm: 1 / 30.48, mm: 1 / 304.8 });
const WEDDING_SERVICES = ['card', 'design', 'printing', 'packing', 'nameLabel', 'other'];

const text = (value, max = 200) => String(value ?? '').trim().slice(0, max);
const key = (value) => text(value).toLowerCase();
const slugify = (value) => key(value).normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
const money = (value) => roundMoney(Number(value) || 0);
const isPublicItem = (item) => item && item.isActive !== false && (item.itemType || 'finished_item') === 'finished_item' && text(item.Item_uuid);

function productUuid(kind, ...parts) {
  return uuidv5(`${kind}:${parts.map((p) => text(p, 80)).join(':')}`, PRODUCT_NAMESPACE);
}

function categoryId(group) {
  return text(group.Item_group_uuid) || `name-${slugify(group.Item_group)}`;
}

function publicImages(images = [], fallback = '') {
  const urls = (images || []).map((img) => text(img && img.url, 500)).filter((url) => /^https:\/\//.test(url));
  if (!urls.length && /^https:\/\//.test(text(fallback, 500))) urls.push(text(fallback, 500));
  return urls.slice(0, 6);
}

function publicRateCard(card) {
  const base = {
    pricingType: card.pricingType,
    unit: text(card.unit, 20) || 'Nos',
    minQty: Number(card.minQty) || 1,
    gstPercent: Number(card.gstPercent) || 0,
  };
  if (card.pricingType === 'per_sqft') {
    return { ...base, ratePerSqft: money(card.ratePerSqft), minBillingSqft: Number(card.minBillingSqft) || 0 };
  }
  if (card.pricingType === 'slab') {
    return { ...base, slabs: (card.slabs || []).map((s) => ({
      minQty: Number(s.minQty) || 0, maxQty: Number(s.maxQty) || 0,
      ratePerPiece: money(s.ratePerPiece), flatPrice: money(s.flatPrice),
    })) };
  }
  return { ...base, ratePerPiece: money(card.ratePerPiece) };
}

function startingPrice(card) {
  if (card.pricingType === 'per_sqft') return money(card.ratePerSqft);
  if (card.pricingType === 'slab') {
    const rates = (card.slabs || []).map((s) => Number(s.ratePerPiece) || 0).filter((n) => n > 0);
    return rates.length ? money(Math.min(...rates)) : null;
  }
  return money(card.ratePerPiece);
}

const DISPLAY_RANK = { thumbnail: 0, photo: 1, mockup: 2, sample: 3 };
const WEB_STATUSES_HIDDEN = new Set(['draft', 'hidden']);

// Public website details for an item, from MIS item_web_profiles. Only these
// fields are ever copied; template artwork and production settings stay in MIS.
function publicProfile(profile) {
  if (!profile) return null;
  const images = (profile.images || [])
    .map((img, index) => ({ url: text(img && img.url, 500), kind: img && img.kind, alt: text(img && img.alt, 160), index }))
    .filter((img) => /^https:\/\//.test(img.url))
    .sort((a, b) => (DISPLAY_RANK[a.kind] ?? 9) - (DISPLAY_RANK[b.kind] ?? 9) || a.index - b.index)
    .slice(0, 12); // as many as MIS keeps for one item
  const link = (value, host) => {
    const v = text(value, 300);
    try { return v && /^https:/.test(v) && host.test(new URL(v).hostname) ? v : ''; } catch { return ''; }
  };
  const seo = profile.seo || {};
  return {
    images: images.map((img) => img.url),
    imageAlts: images.map((img) => img.alt),
    details: {
      description: text(profile.description, 5000), badge: text(profile.badge, 20), sku: text(profile.sku, 40),
      size: text(profile.size, 120), material: text(profile.material, 160), customizationDetails: text(profile.customizationDetails, 1000),
      youtubeUrl: link(profile.youtubeUrl, /(^|\.)(youtube\.com|youtu\.be)$/i), instagramUrl: link(profile.instagramUrl, /(^|\.)instagram\.com$/i),
      seoTitle: text(seo.seoTitle, 70), seoDescription: text(seo.seoDescription, 170), searchIndexable: seo.searchIndexable !== false,
    },
    slug: /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(text(seo.slug, 90)) ? text(seo.slug, 90) : '',
  };
}

// Public view of a design from MIS item_designs: name, photos and the names of
// its editable templates only. Print files, template artwork and layouts stay
// in MIS.
const MAX_DESIGN_PHOTOS = 20; // as many as MIS keeps for one design
function publicDesign(design) {
  const photos = (design.photos || [])
    .map((p) => ({ url: text(p && p.url, 500), alt: text(p && p.alt, 160) }))
    .filter((p) => /^https:\/\//.test(p.url))
    .slice(0, MAX_DESIGN_PHOTOS);
  return {
    designUuid: text(design.designUuid, 40),
    name: text(design.name, 120),
    code: text(design.code, 40),
    images: photos.map((p) => p.url),
    imageAlts: photos.map((p) => p.alt),
    templates: (design.templates || []).filter((t) => t && t.active !== false && text(t.templateUuid))
      .map((t) => ({ templateUuid: text(t.templateUuid, 40), name: text(t.name, 80), side: text(t.side, 20) || 'single' })),
  };
}

// Public view of an add-on option: names, how each choice is charged and its
// selling price. Staff-only production details (vendor, our cost) are never
// read from MIS, and are dropped here too in case they ever arrive.
function publicOption(o) {
  return {
    optionUuid: text(o.optionUuid, 40), name: text(o.name, 60), help: text(o.help, 200),
    selection: o.selection === 'many' ? 'many' : 'one', required: Boolean(o.required),
    choices: (o.choices || []).map((c) => ({
      choiceUuid: text(c.choiceUuid, 40), label: text(c.label, 60), priceType: text(c.priceType, 20) || 'none',
      amount: money(c.amount), isDefault: Boolean(c.isDefault),
    })),
  };
}

// An item's "Options & prices" from MIS, selling fields only (no cost).
function cleanPriceTable(t) {
  if (!t || t.status === 'off' || !text(t.itemUuid)) return null;
  const mode = ['pack', 'piece', 'sqft'].includes(t.mode) ? t.mode : null;
  if (!mode) return null;
  const options = (t.options || []).map((o) => ({ key: text(o.key, 30), name: text(o.name, 40), ask: o.ask !== false })).filter((o) => o.key && o.name);
  const rows = (t.rows || []).filter((r) => r && r.active !== false && Number(r.rate) > 0).map((r) => ({
    rowUuid: text(r.rowUuid, 40),
    values: Object.fromEntries(options.map((o) => [o.key, text(r.values?.[o.key], 60)]).filter(([, v]) => v)),
    qty: Number(r.qty) || 0, rate: Number(r.rate), minSqft: Number(r.minSqft) || 0, days: Number(r.days) || 0, active: true,
  }));
  if (!rows.length || !options.some((o) => o.ask)) return null;
  return { itemUuid: text(t.itemUuid), mode, sizeUnit: ['in', 'ft'].includes(t.sizeUnit) ? t.sizeUnit : '', status: 'active', options, rows };
}

// "From" price shown on the card: the cheapest pack, piece rate or sq ft rate.
function tableStartingPrice(table) {
  const cheapest = [...table.rows].sort((a, b) => a.rate - b.rate)[0];
  return { startingPrice: money(cheapest.rate), startingQty: table.mode === 'pack' ? cheapest.qty : null };
}

// Builds the published catalogue from MIS masters. Products are:
// - finished, active items with an active rate card, in groups that are not
//   raw materials, consumables or outsourced work;
// - non-archived Wedding Card designs that have at least one image.
// Items listed in hiddenItemUuids are never published.
// publishUnpriced: finished items with no rate card appear as "price on
// request" (no price shown). publishWithoutImage: wedding designs with no
// photo appear with imagePlaceholder: true. Both only use selling data.
function buildCatalog({ groups = [], items = [], rateCards = [], weddingParent = null, hiddenItemUuids = [],
  publishUnpriced = false, publishWithoutImage = false, webProfiles = [], designs = [], options = [], priceTables = [] }) {
  // Items priced from their own "Options & prices" (size, GSM, paper…).
  const tableByItem = new Map();
  for (const t of priceTables) {
    const clean = cleanPriceTable(t);
    if (clean) tableByItem.set(clean.itemUuid, clean);
  }
  const activeOptions = options.filter((o) => o && o.status !== 'hidden' && text(o.optionUuid));
  const optionsFor = (item, sizePriced) => optionsForItem(activeOptions, item, { sizePriced }).map(publicOption);
  const hidden = new Set(hiddenItemUuids.map((v) => text(v)).filter(Boolean));
  // Designs from MIS "Website Designs". Published ones add photos; a hidden
  // Wedding Card design takes that card off the website; drafts change nothing.
  const designsByItem = new Map();
  const cardDesign = new Map();
  const sortedDesigns = [...designs].sort((a, b) => (Number(a.sortOrder) || 0) - (Number(b.sortOrder) || 0) || text(a.name).localeCompare(text(b.name)));
  for (const d of sortedDesigns) {
    if (!d || !text(d.itemUuid)) continue;
    if (text(d.weddingCode)) {
      if (d.status === 'published' || d.status === 'hidden') cardDesign.set(`${text(d.itemUuid)}:${text(d.weddingBrand)}:${text(d.weddingCode)}`, d);
      continue;
    }
    if (d.status !== 'published') continue;
    const pd = publicDesign(d);
    if (!pd.designUuid || !pd.images.length) continue;
    if (!designsByItem.has(text(d.itemUuid))) designsByItem.set(text(d.itemUuid), []);
    designsByItem.get(text(d.itemUuid)).push(pd);
  }
  const profileByItem = new Map(webProfiles.filter((p) => text(p.itemUuid)).map((p) => [text(p.itemUuid), p]));
  const groupByName = new Map();
  const groupById = new Map();
  for (const group of groups) {
    if (!text(group.Item_group)) continue;
    groupByName.set(key(group.Item_group), group);
    groupById.set(categoryId(group), group);
  }
  // Rate cards link to items by itemUuid; older cards only carry the item
  // name, so fall back to a case-insensitive itemName match.
  const cardByItem = new Map();
  const cardByName = new Map();
  for (const card of rateCards) {
    if (card.isActive === false || (card.weddingCardVariants || []).length) continue;
    if (text(card.itemUuid) && !cardByItem.has(text(card.itemUuid))) cardByItem.set(text(card.itemUuid), card);
    if (key(card.itemName) && !cardByName.has(key(card.itemName))) cardByName.set(key(card.itemName), card);
  }

  const products = [];
  const skipped = { noItemUuid: 0, notFinishedItem: 0, noRateCard: 0, hiddenGroup: 0, unknownGroup: 0,
    weddingWithoutImage: 0, weddingArchived: 0, weddingHiddenDesign: 0, withDesigns: 0, withOptions: 0, hiddenByOwner: 0, rateCardMatchedByName: 0,
    unpricedPublished: 0, withoutImagePublished: 0, hiddenOnWebsite: 0, withWebsiteDetails: 0, withPriceTable: 0,
    weddingItemFound: Boolean(weddingParent), weddingDesigns: (weddingParent?.weddingCardVariants || []).length };
  const weddingItemUuid = weddingParent ? text(weddingParent.Item_uuid || weddingParent.rateCard_uuid) : '';

  for (const item of items) {
    if (!isPublicItem(item)) {
      if (item && !text(item.Item_uuid)) skipped.noItemUuid += 1; else skipped.notFinishedItem += 1;
      continue;
    }
    if (weddingItemUuid && text(item.Item_uuid) === weddingItemUuid) continue;
    if (hidden.has(text(item.Item_uuid))) { skipped.hiddenByOwner += 1; continue; }
    // Draft or hidden in MIS "Website Items": not on the website.
    const rawProfile = profileByItem.get(text(item.Item_uuid));
    if (rawProfile && WEB_STATUSES_HIDDEN.has(rawProfile.status)) { skipped.hiddenOnWebsite += 1; continue; }
    const web = publicProfile(rawProfile);
    if (web) skipped.withWebsiteDetails += 1;
    const webFields = web ? {
      slug: web.slug || slugify(item.Item_name), images: web.images, imageAlts: web.imageAlts,
      imagePlaceholder: !web.images.length, details: web.details,
    } : {};
    const itemDesigns = designsByItem.get(text(item.Item_uuid));
    if (itemDesigns) {
      skipped.withDesigns += 1;
      webFields.designs = itemDesigns;
      // No product photo yet: use the first design's cover.
      if (!webFields.images || !webFields.images.length) {
        webFields.images = itemDesigns[0].images.slice(0, 1);
        webFields.imageAlts = itemDesigns[0].imageAlts.slice(0, 1);
        webFields.imagePlaceholder = false;
      }
    }
    const group = groupByName.get(key(item.Item_group));
    if (!group) { skipped.unknownGroup += 1; continue; }
    if (HIDDEN_GROUP_TYPES.has(group.groupType)) { skipped.hiddenGroup += 1; continue; }
    const table = tableByItem.get(text(item.Item_uuid));
    if (table) {
      // The item's own price list wins over a rate card: it is what MIS bills.
      skipped.withPriceTable += 1;
      const { startingPrice: from, startingQty } = tableStartingPrice(table);
      products.push({
        productUuid: productUuid('item', item.Item_uuid),
        kind: 'price_table',
        itemUuid: text(item.Item_uuid),
        title: text(item.Item_name),
        slug: slugify(item.Item_name),
        categoryId: categoryId(group),
        images: [],
        imagePlaceholder: true,
        startingPrice: from,
        pricing: {
          pricingType: 'price_table', mode: table.mode, sizeUnit: table.sizeUnit, unit: text(item.unit, 20) || 'Nos', minQty: 1,
          ...(startingQty ? { startingQty } : {}),
          options: table.options.filter((o) => o.ask).map((o) => ({ key: o.key, name: o.name })),
        },
        options: optionsFor(item, table.mode === 'sqft'),
        ...webFields,
        _source: { table },
      });
      continue;
    }
    let card = cardByItem.get(text(item.Item_uuid));
    if (!card && (card = cardByName.get(key(item.Item_name)))) skipped.rateCardMatchedByName += 1;
    if (!card && !publishUnpriced) { skipped.noRateCard += 1; continue; }
    if (!card) {
      skipped.unpricedPublished += 1;
      products.push({
        productUuid: productUuid('item', item.Item_uuid),
        kind: 'price_on_request',
        itemUuid: text(item.Item_uuid),
        title: text(item.Item_name),
        slug: slugify(item.Item_name),
        categoryId: categoryId(group),
        images: [],
        imagePlaceholder: true,
        priceOnRequest: true,
        startingPrice: null,
        pricing: { pricingType: 'on_request', unit: text(item.unit, 20) || 'Nos', minQty: 1 },
        options: optionsFor(item, false),
        ...webFields,
        _source: {},
      });
      continue;
    }
    products.push({
      productUuid: productUuid('item', item.Item_uuid),
      kind: 'rate_card',
      itemUuid: text(item.Item_uuid),
      title: text(item.Item_name),
      slug: slugify(item.Item_name),
      categoryId: categoryId(group),
      images: [],
      imagePlaceholder: true,
      startingPrice: startingPrice(card),
      pricing: publicRateCard(card),
      options: optionsFor(item, card.pricingType === 'per_sqft'),
      ...webFields,
      _source: { card },
    });
  }

  if (weddingParent && !hidden.has(weddingItemUuid)) {
    const group = groupByName.get(key(weddingParent.Item_group || ''));
    const labels = new Map((weddingParent.weddingCardSubcategories || []).map((s) => [text(s.code), text(s.label, 60)]));
    for (const variant of weddingParent.weddingCardVariants || []) {
      if (variant.isDeleted) { skipped.weddingArchived += 1; continue; }
      const design = cardDesign.get(`${weddingItemUuid}:${text(variant.brand, 12)}:${text(variant.code, 5)}`);
      if (design && design.status === 'hidden') { skipped.weddingHiddenDesign += 1; continue; }
      const extra = design ? publicDesign(design) : null;
      // The card's own photos first, then photos added in Website Designs.
      const images = [...new Set([...publicImages(variant.images, variant.imageUrl), ...(extra ? extra.images : [])])].slice(0, MAX_DESIGN_PHOTOS);
      if (!images.length && !publishWithoutImage) { skipped.weddingWithoutImage += 1; continue; }
      if (!images.length) skipped.withoutImagePublished += 1;
      const brand = text(variant.brand, 12);
      const code = text(variant.code, 5);
      const quote = calculateWeddingQuote(variant, 100);
      products.push({
        productUuid: productUuid('wedding', weddingItemUuid, brand, code),
        kind: 'wedding_card',
        itemUuid: weddingItemUuid,
        title: `${labels.get(brand) || `SK (${brand})`} ${code}`,
        slug: slugify(`${brand}-${code}`),
        categoryId: group ? categoryId(group) : 'wedding-cards',
        images,
        imagePlaceholder: !images.length,
        brand,
        code,
        startingPrice: quote.error ? null : quote.discountedUnitPrice,
        pricing: { pricingType: 'wedding_card', unit: 'Nos', minQty: 1, services: WEDDING_SERVICES },
        ...(extra ? { designUuid: extra.designUuid, templates: extra.templates } : {}),
        _source: { variant },
      });
    }
  }

  skipped.withOptions = products.filter((p) => p.options && p.options.length).length;

  // Categories: every group holding a product, plus its ancestors.
  const counts = new Map();
  for (const p of products) counts.set(p.categoryId, (counts.get(p.categoryId) || 0) + 1);
  const wanted = new Set();
  for (const id of counts.keys()) {
    let current = groupById.get(id);
    const seen = new Set();
    while (current && !seen.has(categoryId(current))) {
      const id2 = categoryId(current);
      seen.add(id2);
      wanted.add(id2);
      current = text(current.parentGroup_uuid) ? groupById.get(text(current.parentGroup_uuid))
        : text(current.parentGroup) ? groupByName.get(key(current.parentGroup)) : null;
    }
  }
  const categories = [...wanted].map((id) => {
    const g = groupById.get(id);
    const parent = text(g.parentGroup_uuid) ? groupById.get(text(g.parentGroup_uuid))
      : text(g.parentGroup) ? groupByName.get(key(g.parentGroup)) : null;
    return { categoryId: id, name: text(g.Item_group), slug: slugify(g.Item_group),
      parentId: parent ? categoryId(parent) : null, productCount: counts.get(id) || 0 };
  });
  if (counts.has('wedding-cards') && !groupById.has('wedding-cards')) {
    categories.push({ categoryId: 'wedding-cards', name: 'Wedding Cards', slug: 'wedding-cards', parentId: null, productCount: counts.get('wedding-cards') });
  }
  categories.sort((a, b) => a.name.localeCompare(b.name));
  return { categories, products, skipped };
}

// The only shape a product ever has outside this module. Lists only need to
// know how many designs an item has; its own page gets them all.
function toPublicProduct(product, { full = false } = {}) {
  const out = {
    productUuid: product.productUuid, kind: product.kind, itemUuid: product.itemUuid,
    title: product.title, slug: product.slug, categoryId: product.categoryId,
    images: product.images, imagePlaceholder: Boolean(product.imagePlaceholder),
    priceOnRequest: Boolean(product.priceOnRequest),
    startingPrice: product.startingPrice, pricing: product.pricing,
  };
  if (product.priceHeld) out.priceHeld = true;
  if (product.website) out.website = { ...product.website };
  if (product.kind === 'wedding_card') {
    out.brand = product.brand; out.code = product.code;
    if (product.designUuid) { out.designUuid = product.designUuid; out.templates = (product.templates || []).map((t) => ({ ...t })); }
  }
  if (product.options && product.options.length) {
    out.options = product.options.map((o) => ({ ...o, choices: o.choices.map((c) => ({ ...c })) }));
  }
  if (product.designs) out.designCount = product.designs.length;
  if (product.designs && full) {
    out.designs = product.designs.map((d) => ({ ...d, images: [...d.images], imageAlts: [...d.imageAlts], templates: d.templates.map((t) => ({ ...t })) }));
  }
  if (product.details) { out.details = { ...product.details }; out.imageAlts = product.imageAlts || []; }
  return out;
}

function toFeet(value, unit) {
  const factor = SIZE_UNITS[unit];
  const n = Number(value);
  if (!factor || !Number.isFinite(n) || n <= 0) return NaN;
  const ft = n * factor;
  return ft > 0 && ft <= 1000 ? ft : NaN;
}

function validQty(value) {
  const n = Number(value);
  return Number.isSafeInteger(n) && n >= 1 && n <= 1000000 ? n : null;
}

function quoteRateCard(product, input) {
  const card = product._source.card;
  const qty = validQty(input.qty);
  if (!qty) return { error: 'Quantity must be a whole number from 1 to 1,000,000' };
  if (qty < (Number(card.minQty) || 1)) return { error: `Minimum quantity is ${Number(card.minQty) || 1}` };
  let widthFt = 0;
  let heightFt = 0;
  if (card.pricingType === 'per_sqft') {
    const unit = text(input.sizeUnit || 'ft', 4);
    widthFt = toFeet(input.width, unit);
    heightFt = toFeet(input.height, unit);
    if (!Number.isFinite(widthFt) || !Number.isFinite(heightFt)) return { error: 'Enter width and height in ft, in, cm or mm' };
  }
  const result = computeRateCardAmount(card, { widthFt, heightFt, qty });
  if (result.error) return { error: result.error };
  const baseAmount = money(result.amount);
  let line;
  if (card.pricingType === 'per_sqft') {
    line = { label: text(product.title), qty, rate: money(result.unitAmount), unit: `per piece (${roundMoney(result.sqft)} sq ft)`, total: baseAmount };
  } else if (card.pricingType === 'slab') {
    const flat = Number(result.matchedSlab.flatPrice) > 0;
    line = { label: text(product.title), qty, rate: flat ? baseAmount : money(result.matchedSlab.ratePerPiece), unit: flat ? 'package' : 'per piece', total: baseAmount };
  } else {
    line = { label: text(product.title), qty, rate: money(result.unitAmount), unit: 'per piece', total: baseAmount };
  }
  // Add-on options (printing sides, lamination, frame, installation…) priced
  // with the same MIS option engine, on top of the rate card amount.
  const addons = priceOptions(product.options || [], input.addons, {
    qty, baseAmount,
    sqftPerPiece: card.pricingType === 'per_sqft' ? result.sqft : 0,
    perimeterFtPerPiece: card.pricingType === 'per_sqft' ? 2 * (widthFt + heightFt) : 0,
  });
  if (addons.error) return { error: addons.error };
  const subtotal = money(baseAmount + addons.total);
  const chosen = addons.chosen.map(({ option, choice }) => ({ optionUuid: option.optionUuid, choiceUuid: choice.choiceUuid, label: `${option.name}: ${choice.label}` }));
  const gstPercent = Number(card.gstPercent) || 0;
  const { gst } = computeGst(subtotal, gstPercent);
  return { qty, inputs: { widthFt: roundMoney(widthFt), heightFt: roundMoney(heightFt), addons: chosen }, lines: [line, ...addons.lines],
    subtotal, gstPercent, gst: money(gst), total: money(subtotal + money(gst)) };
}

// Item "Options & prices": the customer picks each option (size, GSM…), the
// MIS price list gives the amount, and add-ons go on top as for rate cards.
function quotePriceTable(product, input) {
  const table = product._source.table;
  const qty = validQty(input.qty);
  if (!qty) return { error: 'Quantity must be a whole number from 1 to 1,000,000' };
  const raw = input.choices && typeof input.choices === 'object' && !Array.isArray(input.choices) ? input.choices : {};
  const values = {};
  for (const o of table.options) if (o.ask && typeof raw[o.key] === 'string') values[o.key] = text(raw[o.key], 60);
  const width = Number(input.width) || 0;
  const height = Number(input.height) || 0;
  if (table.mode === 'sqft' && !(width > 0 && width <= 100000 && height > 0 && height <= 100000)) {
    return { error: `Enter width and height in ${table.sizeUnit === 'in' ? 'inches' : 'feet'}` };
  }
  const q = quoteTable(table, { values, qty, width, height });
  if (q.error) return { error: q.noRow ? 'This combination is not in our price list. Ask us for a quote.' : q.error };
  const baseAmount = money(q.amount);
  const toFt = table.sizeUnit === 'in' ? 1 / 12 : 1;
  const addons = priceOptions(product.options || [], input.addons, {
    qty, baseAmount,
    sqftPerPiece: table.mode === 'sqft' ? q.sqft : 0,
    perimeterFtPerPiece: table.mode === 'sqft' ? 2 * (width + height) * toFt : 0,
  });
  if (addons.error) return { error: addons.error };
  const subtotal = money(baseAmount + addons.total);
  const chosen = addons.chosen.map(({ option, choice }) => ({ optionUuid: option.optionUuid, choiceUuid: choice.choiceUuid, label: `${option.name}: ${choice.label}` }));
  const line = { label: text(product.title), qty, rate: money(q.rate), unit: 'per piece', total: baseAmount };
  return {
    qty,
    // The size is shown from width/height on the line, so it is not repeated in the summary.
    inputs: { choices: values, summary: text(table.mode === 'sqft' ? q.summary.split(' · ').slice(1).join(' · ') : q.summary, 300), dispatchDays: q.days || 0,
      ...(table.mode === 'sqft' ? { width, height, sizeUnit: table.sizeUnit } : {}), addons: chosen },
    lines: [line, ...addons.lines], subtotal, gstPercent: 0, gst: 0, total: subtotal,
  };
}

/** The options still possible for a price-list product after the earlier answers. */
function priceChoices(product, picked = {}) {
  if (product.kind !== 'price_table') return { error: 'This product has no options to choose.' };
  const raw = picked && typeof picked === 'object' && !Array.isArray(picked) ? picked : {};
  const values = {};
  for (const o of product._source.table.options) if (typeof raw[o.key] === 'string') values[o.key] = text(raw[o.key], 60);
  const out = choicesFor(product._source.table, values);
  return { options: out.options.map((o) => ({ key: o.key, name: o.name, unit: o.unit || '', values: o.values, value: o.value || '' })),
    quantities: out.quantities, complete: out.complete };
}

function quoteWeddingCard(product, input) {
  const qty = validQty(input.qty);
  if (!qty) return { error: 'Quantity must be a whole number from 1 to 1,000,000' };
  const overrides = {};
  if (input.selected != null) {
    if (!Array.isArray(input.selected) || input.selected.some((s) => !WEDDING_SERVICES.includes(s))) {
      return { error: 'Invalid services' };
    }
    overrides.selected = Object.fromEntries(WEDDING_SERVICES.map((s) => [s, input.selected.includes(s)]));
  }
  if (input.nameLabelQty != null) overrides.nameLabelQty = input.nameLabelQty;
  // Never pass markup or discount: public callers cannot change them.
  const quote = calculateWeddingQuote(product._source.variant, qty, overrides);
  if (quote.error) return { error: quote.error };
  const lines = quote.lines.filter((l) => l.selected).map((l) => ({
    label: text(l.label, 45), qty: l.qty, rate: money(l.rate), unit: l.unit, total: money(l.total),
  }));
  return { qty, inputs: { selected: WEDDING_SERVICES.filter((s) => quote.selected[s]), nameLabelQty: quote.nameLabelQty },
    lines, subtotal: money(quote.amount), gstPercent: 0, gst: 0, total: money(quote.amount) };
}

function signQuote(payload, secret) {
  if (!secret) return null;
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function verifyQuoteToken(token, secret, now = Date.now()) {
  if (!secret || typeof token !== 'string' || !token.includes('.')) return null;
  const [body, sig] = token.split('.');
  const expected = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString());
    return Date.parse(payload.expiresAt) > now ? payload : null;
  } catch { return null; }
}

function priceQuote(product, input = {}, { secret, now = new Date(), ttlMinutes = 30 } = {}) {
  if (product.priceOnRequest) return { error: 'This product is priced on request. Ask us for a quote.', priceOnRequest: true };
  const result = product.kind === 'wedding_card' ? quoteWeddingCard(product, input)
    : product.kind === 'price_table' ? quotePriceTable(product, input) : quoteRateCard(product, input);
  if (result.error) return result;
  const expiresAt = new Date(now.getTime() + ttlMinutes * 60000).toISOString();
  const snapshot = { productUuid: product.productUuid, itemUuid: product.itemUuid, currency: 'INR',
    ...result, pricedAt: now.toISOString(), expiresAt };
  return { ...snapshot, quoteToken: signQuote(snapshot, secret) };
}

// Same rules as MIS findWeddingCardParent(), read-only: the Wedding Card Item
// first, then a legacy Wedding Card Rate Card.
const WEDDING_CARD_NAME = /^\s*wedding cards?\s*$/i;
async function findWeddingParent(mis) {
  return (await mis.findOne('items', { Item_name: WEDDING_CARD_NAME }))
    || (await mis.findOne('items', { Item_name: /wedding\s*cards?/i }))
    || (await mis.findOne('ratecards', { itemName: WEDDING_CARD_NAME }));
}

export async function loadMisCatalogInputs(mis) {
  let visibilityReady = true;
  const onVisibilityError = () => { visibilityReady = false; return []; };
  const [groups, items, rateCards, weddingParent, webProfiles, designs, options, priceTables] = await Promise.all([
    mis.find('itemgroups', {}, { Item_group_uuid: 1, Item_group: 1, parentGroup_uuid: 1, parentGroup: 1, groupType: 1 }),
    mis.find('items', { isActive: { $ne: false } }, { Item_uuid: 1, Item_name: 1, Item_group: 1, itemType: 1, isActive: 1, unit: 1 }),
    mis.find('ratecards', { isActive: { $ne: false } }, { weddingCardVariants: 0, notes: 0 }),
    findWeddingParent(mis),
    // Public fields only; template artwork and production settings are never read.
    mis.find('item_web_profiles', {}, {
      itemUuid: 1, status: 1, sku: 1, badge: 1, description: 1, size: 1, material: 1, customizationDetails: 1,
      'images.url': 1, 'images.kind': 1, 'images.alt': 1, youtubeUrl: 1, instagramUrl: 1,
      'seo.seoTitle': 1, 'seo.seoDescription': 1, 'seo.slug': 1, 'seo.searchIndexable': 1,
    }).catch(onVisibilityError),
    // Public fields only; print files, template artwork and layouts are never read.
    mis.find('item_designs', { status: { $in: ['published', 'hidden'] } }, {
      designUuid: 1, itemUuid: 1, weddingBrand: 1, weddingCode: 1, name: 1, code: 1, status: 1, sortOrder: 1,
      'photos.url': 1, 'photos.alt': 1, 'templates.templateUuid': 1, 'templates.name': 1, 'templates.side': 1, 'templates.active': 1,
    }).catch(onVisibilityError),
    // Selling fields only; staff-only production details (vendor, our cost) are never read.
    mis.find('item_options', { status: 'active' }, {
      optionUuid: 1, name: 1, help: 1, scope: 1, groupNames: 1, itemUuids: 1, excludeItemUuids: 1, selection: 1, required: 1,
      status: 1, sortOrder: 1, 'choices.choiceUuid': 1, 'choices.label': 1, 'choices.priceType': 1, 'choices.amount': 1,
      'choices.isDefault': 1, 'choices.active': 1,
    }).catch(() => []),
    // Selling fields only; our cost per row (rows.cost) is never read.
    mis.find('item_price_tables', { status: 'active' }, {
      itemUuid: 1, mode: 1, sizeUnit: 1, status: 1, 'options.key': 1, 'options.name': 1, 'options.ask': 1,
      'rows.rowUuid': 1, 'rows.values': 1, 'rows.qty': 1, 'rows.rate': 1, 'rows.minSqft': 1, 'rows.days': 1, 'rows.active': 1,
    }).catch(() => []),
  ]);
  return { groups, items, rateCards, weddingParent, webProfiles, designs, options, priceTables, visibilityReady };
}

export {
  buildCatalog, toPublicProduct, priceQuote, priceChoices, verifyQuoteToken, signQuote, toFeet, slugify, productUuid,
};
