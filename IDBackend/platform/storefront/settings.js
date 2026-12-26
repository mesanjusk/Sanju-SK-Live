// What staff may change for the new shop pages: packages, extra charges,
// discounts, tax, delivery, category names, WhatsApp number and tracking IDs.
//
// One document in the existing `settings` collection ({ key: 'storefront' }).
// Saves are checked against the revision the screen loaded, and the last ten
// versions are kept so a change can be undone.

import { cleanText, slugify } from './attributes.js';

export class SettingsError extends Error {}
export class SettingsConflict extends Error {}
const KEY = 'storefront', KEEP = 10;

export const PACKAGE_ADDONS = Object.freeze(['Save the date', 'Welcome banner', 'Wedding itinerary', 'Room tags', 'Luggage tags', 'Gift tags', 'Thank-you cards',
  'Wedding signage', 'Table numbers', 'QR location cards', 'Digital invitation', 'Wedding PDF']);

const pack = (name, includes) => ({ id: slugify(name), name, includes, addons: [...PACKAGE_ADDONS], pricePaise: null, priceNote: '', active: true });

export function defaultSettings() {
  return {
    revision: 0,
    policy: { holdSuspiciousPrices: true, requireApproval: false, showWithoutPhoto: true },
    whatsapp: '',
    packages: [
      pack('Printed cards and PDF invitation', ['Printed wedding card', 'PDF invitation for WhatsApp']),
      pack('Printed cards and digital invitation', ['Printed wedding card', 'Invitation website with RSVP']),
      pack('Cards and welcome board', ['Printed wedding card', 'Welcome board']),
      pack('Cards with printed envelopes', ['Printed wedding card', 'Envelope printing']),
      pack('Cards with Haldi and Mehendi stationery', ['Printed wedding card', 'Haldi card', 'Mehendi card']),
      pack('Complete wedding stationery', ['Printed wedding card', 'PDF invitation for WhatsApp', 'Welcome board', 'Gift tags', 'Thank-you cards']),
    ],
    // Extras customers can tick. A null rate means "we will quote this".
    charges: [
      ['Additional insert', 'per_piece'], ['Envelope printing', 'per_100'], ['Foiling', 'per_100'], ['Embossing', 'per_100'],
      ['Laser cutting', 'per_100'], ['Guest names on envelopes', 'per_piece'], ['Accessories (thread, tassel, seal)', 'per_piece'],
    ].map(([label, type]) => ({ id: slugify(label), label, type, rate: null, minQty: 1, appliesTo: 'wedding', active: true })),
    delivery: [
      { id: 'pickup', label: 'Collect from the Gondia showroom', pricePaise: 0, note: '' },
      { id: 'delivery', label: 'Deliver to my address', pricePaise: null, note: 'We confirm the delivery charge for your city.' },
    ],
    discounts: [],
    tax: { enabled: false, label: 'GST', basisPoints: 0 },
    categories: {},
    // Wedding websites (Admin → E-Invite). No price means free.
    websites: { show: true, pricePaise: null },
    locations: [],
    analytics: { ga4: '', metaPixel: '', googleAds: '', googleAdsLabel: '', searchConsole: '', ask: false },
  };
}

// ---- reading what an admin screen sends --------------------------------------
const list = (value, max, fn) => (Array.isArray(value) ? value.slice(0, max).map(fn).filter(Boolean) : []);
const flag = (value, fallback) => (typeof value === 'boolean' ? value : fallback);
function whole(value, { min = 0, max, label, empty = null }) {
  if (value === '' || value === null || value === undefined) return empty;
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < min || n > max) throw new SettingsError(`${label} is not valid.`);
  return n;
}
const id = (value, fallback) => slugify(value) || slugify(fallback);
const pattern = (value, re, label) => {
  const v = cleanText(value, 60);
  if (v && !re.test(v)) throw new SettingsError(`${label} is not valid.`);
  return v;
};
const isoDate = (value, label) => {
  const v = cleanText(value, 10);
  if (v && (!/^\d{4}-\d\d-\d\d$/.test(v) || Number.isNaN(Date.parse(v)))) throw new SettingsError(`${label} is not a valid date.`);
  return v;
};

const PARSERS = {
  policy: (v, cur) => ({
    holdSuspiciousPrices: flag(v?.holdSuspiciousPrices, cur.holdSuspiciousPrices),
    requireApproval: flag(v?.requireApproval, cur.requireApproval),
    showWithoutPhoto: flag(v?.showWithoutPhoto, cur.showWithoutPhoto),
  }),
  whatsapp: (v) => {
    const digits = String(v ?? '').replace(/\D/g, '');
    if (digits && !/^\d{10,15}$/.test(digits)) throw new SettingsError('Enter the WhatsApp number with its country code, for example 919372333633.');
    return digits.length === 10 ? '91' + digits : digits;
  },
  packages: (v) => list(v, 20, (p) => {
    const name = cleanText(p?.name, 80);
    if (!name) return null;
    return {
      id: id(p.id, name), name, includes: list(p.includes, 12, (x) => cleanText(x, 80)), addons: list(p.addons, 20, (x) => cleanText(x, 60)),
      pricePaise: whole(p.pricePaise, { min: 100, max: 1e10, label: `Price of ${name}` }), priceNote: cleanText(p.priceNote, 100), active: p.active !== false,
    };
  }),
  charges: (v) => list(v, 40, (c) => {
    const label = cleanText(c?.label, 60);
    if (!label) return null;
    if (!['per_piece', 'per_100', 'flat', 'percent'].includes(c.type)) throw new SettingsError(`Choose how ${label} is charged.`);
    // paise, or basis points when the charge is a percentage.
    const rate = whole(c.rate, { min: 1, max: c.type === 'percent' ? 10000 : 1e9, label: `Rate of ${label}` });
    return { id: id(c.id, label), label, type: c.type, rate, minQty: whole(c.minQty, { min: 1, max: 1000000, label: 'Minimum quantity', empty: 1 }), appliesTo: c.appliesTo === 'all' ? 'all' : 'wedding', active: c.active !== false };
  }),
  delivery: (v) => list(v, 10, (d) => {
    const label = cleanText(d?.label, 80);
    return label ? { id: id(d.id, label), label, pricePaise: whole(d.pricePaise, { max: 1e8, label: 'Delivery charge' }), note: cleanText(d.note, 160) } : null;
  }),
  discounts: (v) => list(v, 20, (d) => {
    const label = cleanText(d?.label, 60);
    if (!label) return null;
    if (!['flat', 'percent'].includes(d.type)) throw new SettingsError(`Choose how ${label} is worked out.`);
    return {
      id: id(d.id, label), label, type: d.type, value: whole(d.value, { min: 1, max: d.type === 'percent' ? 9000 : 1e9, label, empty: 0 }),
      minQty: whole(d.minQty, { min: 1, max: 1000000, label: 'Minimum quantity', empty: 1 }), validUntil: isoDate(d.validUntil, 'Last day'), active: d.active === true,
    };
  }),
  tax: (v) => ({ enabled: v?.enabled === true, label: cleanText(v?.label, 20) || 'GST', basisPoints: whole(v?.basisPoints, { max: 5000, label: 'Tax rate', empty: 0 }) }),
  websites: (v, cur) => ({ show: flag(v?.show, cur.show), pricePaise: whole(v?.pricePaise, { min: 100, max: 1e9, label: 'Wedding website price' }) }),
  categories: (v) => {
    const out = {};
    for (const [key, c] of Object.entries(v && typeof v === 'object' && !Array.isArray(v) ? v : {}).slice(0, 200)) {
      const catId = cleanText(key, 80), name = cleanText(c?.name, 50), mergeInto = cleanText(c?.mergeInto, 80);
      if (catId && (name || mergeInto || c?.hidden)) out[catId] = { name, mergeInto: mergeInto === catId ? '' : mergeInto, hidden: c?.hidden === true };
    }
    return out;
  },
  locations: (v) => list(v, 20, (l) => {
    const name = cleanText(l?.name, 60), text = cleanText(l?.text, 1500);
    if (!name) return null;
    if (l.active === true && text.length < 200) throw new SettingsError(`Write at least 200 characters about how you serve ${name}. Search engines ignore or penalise copied town pages.`);
    return { slug: id(l.slug, 'wedding-cards-' + name), name, text, delivery: cleanText(l.delivery, 300), active: l.active === true };
  }),
  analytics: (v) => ({
    ask: v?.ask === true,
    ga4: pattern(v?.ga4, /^G-[A-Z0-9]{4,20}$/, 'Google Analytics ID'), metaPixel: pattern(v?.metaPixel, /^\d{8,20}$/, 'Meta Pixel ID'),
    googleAds: pattern(v?.googleAds, /^AW-\d{6,15}$/, 'Google Ads ID'), googleAdsLabel: pattern(v?.googleAdsLabel, /^[\w-]{6,40}$/, 'Google Ads label'),
    searchConsole: pattern(v?.searchConsole, /^[\w-]{20,60}$/, 'Search Console code'),
  }),
};
const unique = (rows, field, what) => {
  const ids = rows.map((r) => r[field]);
  if (new Set(ids).size !== ids.length) throw new SettingsError(`Two ${what} have the same name.`);
};

/** Validate the parts present in `input` and lay them over `current`. */
export function parseSettings(input, current = defaultSettings()) {
  const next = { ...current };
  for (const [key, parse] of Object.entries(PARSERS)) if (input && Object.hasOwn(input, key)) next[key] = parse(input[key], current[key]);
  unique(next.packages, 'id', 'packages'); unique(next.charges, 'id', 'charges'); unique(next.discounts, 'id', 'discounts');
  unique(next.delivery, 'id', 'delivery options'); unique(next.locations, 'slug', 'locations');
  return next;
}

/** Stored settings over the defaults, so a new option always has a value. */
export function mergeSettings(stored) {
  const base = defaultSettings();
  if (!stored) return base;
  const out = { ...base, ...stored, policy: { ...base.policy, ...stored.policy }, analytics: { ...base.analytics, ...stored.analytics } };
  return out;
}

export async function readSettings(db) {
  const row = await db.collection('settings').findOne({ key: KEY });
  return { ...mergeSettings(row?.value), revision: row?.revision || 0, updatedAt: row?.updatedAt || null, updatedBy: row?.updatedBy || '' };
}

export async function saveSettings(db, { input, revision, actor }) {
  const row = await db.collection('settings').findOne({ key: KEY });
  const at = row?.revision || 0;
  if (Number(revision) !== at) throw new SettingsConflict('Someone else changed these settings. Reload and try again.');
  const { revision: _r, updatedAt: _a, updatedBy: _b, ...current } = mergeSettings(row?.value);
  const value = parseSettings(input, current);
  delete value.revision;
  const now = new Date(), by = cleanText(actor, 150) || 'Staff';
  const previous = [...(row?.previous || []), { revision: at, value: row ? row.value : current, updatedAt: row?.updatedAt || null, updatedBy: row?.updatedBy || '' }].slice(-KEEP);
  const set = { value, revision: at + 1, updatedAt: now, updatedBy: by, previous };
  if (row) {
    const { matchedCount } = await db.collection('settings').updateOne({ key: KEY, revision: at }, { $set: set });
    if (!matchedCount) throw new SettingsConflict('Someone else changed these settings. Reload and try again.');
  } else {
    try { await db.collection('settings').insertOne({ key: KEY, ...set }); } catch (error) {
      if (error?.code === 11000) throw new SettingsConflict('Someone else changed these settings. Reload and try again.');
      throw error;
    }
  }
  return readSettings(db);
}

export async function settingsHistory(db) {
  const row = await db.collection('settings').findOne({ key: KEY });
  return (row?.previous || []).map(({ revision, updatedAt, updatedBy }) => ({ revision, updatedAt, updatedBy })).reverse();
}

/** Bring back an earlier version as a new one, so the restore can itself be undone. */
export async function restoreSettings(db, { to, revision, actor }) {
  const row = await db.collection('settings').findOne({ key: KEY });
  const old = row?.previous?.find((p) => p.revision === Number(to));
  if (!old) throw new SettingsError('That version is no longer kept.');
  return saveSettings(db, { input: mergeSettings(old.value), revision, actor });
}

/** The parts a browser may read. */
export function publicSettings(s) {
  return {
    whatsapp: s.whatsapp,
    analytics: { ga4: s.analytics.ga4, metaPixel: s.analytics.metaPixel, googleAds: s.analytics.googleAds, googleAdsLabel: s.analytics.googleAdsLabel, ask: s.analytics.ask === true },
  };
}
