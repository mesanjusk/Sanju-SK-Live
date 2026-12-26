// Wedding websites in the shop: the same cart and order flow as a printed card.
//
// A design is a published E-Invite theme (Admin → E-Invite). When a customer
// orders one, the E-Invite module makes a private draft for that browser and
// the cart line points to it (`website.invitationId`). The customer fills it in
// with the live editor, confirms the order, and staff publish it from the
// order. Everything here lives in website collections (web_einvite_*).

import { createHash, createHmac } from 'node:crypto';
import { v5 as uuidv5 } from 'uuid';

export const WEBSITE_KIND = 'website';
// Also in modules/einvite/src/lib/invitation-access.ts: a draft that only an order can publish.
export const SHOP_MODE = 'SHOP_ORDER';
export const WEBSITE_CATEGORY = Object.freeze({ categoryId: 'wedding-websites', name: 'Wedding websites', slug: 'wedding-websites', parentId: null });
const NAMESPACE = '6f1c2a5e-9d3b-5c7a-8e41-2b9d0c7f3a10', SITE = 'https://www.sanjusk.in';
const THEMES = 'einvite_themes', SITES = 'einvite_invitations', EVENTS = 'einvite_events', MEDIA = 'einvite_media', RSVPS = 'einvite_rsvps', LINKS = 'einvite_phone_links';
const OBJECT_ID = /^[0-9a-f]{24}$/i;

export class WebsiteError extends Error {}

const text = (v, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
export const websiteUuid = (themeId) => uuidv5('website:' + themeId, NAMESPACE);
/** Our own artwork, or a photo staff uploaded. */
const picture = (v) => (/^\/invite-designs\/[a-z0-9-]+\.webp$/.test(v || '') || /^https:\/\/(?:res\.cloudinary\.com|images\.unsplash\.com)\/[^\s"'<>]+$/.test(v || '') ? v : '');

/** Published designs in the shape of a shop product. An empty price means free. */
export async function websiteProducts(db, { websites } = {}) {
  if (websites?.show === false) return [];
  const rows = await db.collection(THEMES).find({ type: 'WEBSITE', isPublished: true }, { projection: { name: 1, slug: 1, description: 1, previewImage: 1, eventCategory: 1, sortOrder: 1 }, maxTimeMS: 5000 }).sort({ sortOrder: 1, _id: 1 }).limit(200).toArray();
  return rows.filter((t) => text(t.name) && /^[a-z0-9-]{1,120}$/.test(t.slug || '')).map((t) => {
    const themeId = String(t._id), image = picture(t.previewImage), name = text(t.name, 80);
    return {
      productUuid: websiteUuid(themeId), kind: WEBSITE_KIND, itemUuid: '', slug: 'website-' + t.slug, categoryId: WEBSITE_CATEGORY.categoryId,
      title: /website|invitation/i.test(name) ? name : `${name} ${(t.eventCategory || 'wedding') === 'wedding' ? 'wedding' : 'invitation'} website`,
      images: image ? [image] : [], imagePlaceholder: !image,
      startingPrice: (Number(websites?.pricePaise) || 0) / 100, pricing: { pricingType: 'website', unit: 'Website', minQty: 1 },
      website: { themeId, designSlug: t.slug, previewUrl: '/preview/' + t.slug, description: text(t.description, 600) },
    };
  });
}

/** Adds the designs after the MIS products, with their own category next to the wedding cards. */
export function withWebsites(catalogue, designs) {
  if (!designs.length) return catalogue;
  const categories = [...catalogue.categories], at = categories.findIndex((c) => /wedding\s*cards?/i.test(c.name));
  categories.splice(at + 1 || categories.length, 0, { ...WEBSITE_CATEGORY, productCount: designs.length });
  return { ...catalogue, categories, products: [...catalogue.products, ...designs] };
}

// ---- who owns a draft ---------------------------------------------------------
// Same rule as modules/einvite/src/lib/otp.ts.
const hashToken = (token) => createHash('sha256').update(`${token}:${process.env.AUTH_SECRET ?? 'einvite-otp-dev-pepper'}`).digest('hex');
export function readCookie(header, name) {
  for (const part of String(header || '').split(';')) { const i = part.indexOf('='); if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim(); }
  return '';
}
/** True when this browser started the draft (its private cookie proves it). */
export const ownsDraft = (site, cookies) => {
  const raw = site?.draftSecretHash && readCookie(cookies, 'einv_draft_' + site._id);
  return Boolean(raw) && hashToken(raw) === site.draftSecretHash;
};

/** The draft a browser wants to put in its cart. */
export async function claimDraft(db, { invitationId, cookies, product, newId }) {
  if (!OBJECT_ID.test(invitationId || '')) throw new WebsiteError('Start the website again.');
  const site = await db.collection(SITES).findOne({ _id: newId(invitationId) }, { projection: { draftSecretHash: 1, customerEditorMode: 1, themeId: 1, status: 1 } });
  if (!site || site.customerEditorMode !== SHOP_MODE || site.status !== 'DRAFT' || String(site.themeId) !== product.website.themeId || !ownsDraft(site, cookies)) throw new WebsiteError('Start the website again.');
  const used = await db.collection('cart_items').countDocuments({ 'website.invitationId': String(site._id), status: { $in: ['in_cart', 'ordered'] } });
  if (used) throw new WebsiteError('This website is already in your cart.');
  return { invitationId: String(site._id) };
}

// ---- reading ------------------------------------------------------------------
const FIELDS = { slug: 1, status: 1, brideName: 1, groomName: 1, weddingDate: 1, customerEventDateConfirmedAt: 1, venueName: 1, venueAddress: 1, themeId: 1, publishedAt: 1, draftSecretHash: 1, orderNumber: 1 };
const names = (s) => [text(s.brideName, 80), text(s.groomName, 80)].filter(Boolean).join(' & ');
const day = (d) => (d instanceof Date && !Number.isNaN(d.getTime()) ? d.toISOString().slice(0, 10) : '');
const stateOf = (s) => (s.status === 'PUBLISHED' ? 'published' : s.publishedAt ? 'paused' : 'draft');

/** invitationId -> what the cart and the customer's own pages show. */
export async function websiteSummaries(db, ids, { newId, cookies = '' }) {
  const wanted = [...new Set(ids)].filter((id) => OBJECT_ID.test(id || ''));
  if (!wanted.length) return new Map();
  const rows = await db.collection(SITES).find({ _id: { $in: wanted.map((id) => newId(id)) } }, { projection: FIELDS }).toArray();
  return new Map(rows.map((s) => [String(s._id), {
    themeId: String(s.themeId || ''), names: names(s), date: s.customerEventDateConfirmedAt ? day(s.weddingDate) : '', state: stateOf(s),
    url: s.status === 'PUBLISHED' ? '/invite/' + s.slug : '', editUrl: ownsDraft(s, cookies) ? `/design/${s._id}?edit=1` : '',
  }]));
}

/** Everything staff check before publishing, and the guests' replies afterwards. */
export async function websiteForStaff(db, invitationId, { newId }) {
  const site = OBJECT_ID.test(invitationId || '') ? await db.collection(SITES).findOne({ _id: newId(invitationId) }, { projection: FIELDS }) : null;
  if (!site) return { invitationId, missing: true };
  const own = { invitationId: site._id };
  const [events, media, replies] = await Promise.all([
    db.collection(EVENTS).find(own, { projection: { name: 1, date: 1, time: 1, venueName: 1, order: 1 } }).sort({ order: 1 }).limit(30).toArray(),
    db.collection(MEDIA).find(own, { projection: { isAuto: 1 } }).limit(100).toArray(),
    db.collection(RSVPS).find(own, { projection: { status: 1, guestCount: 1 } }).limit(5000).toArray(),
  ]);
  const count = (status) => replies.filter((r) => r.status === status).length, dateSet = Boolean(site.customerEventDateConfirmedAt), problems = [];
  if (!text(site.brideName) || !text(site.groomName)) problems.push('The names are missing.');
  if (!dateSet) problems.push('The wedding date is not set.');
  return {
    invitationId: String(site._id), state: stateOf(site), names: names(site), date: dateSet ? day(site.weddingDate) : '', venue: [text(site.venueName), text(site.venueAddress, 300)].filter(Boolean).join(', '),
    events: events.map((e) => ({ name: text(e.name, 100), date: day(e.date), time: text(e.time, 60), venue: text(e.venueName) })),
    photos: media.filter((m) => !m.isAuto).length, samplePhotos: media.filter((m) => m.isAuto).length, problems, notes: text(site.venueName) ? [] : ['No venue yet.'],
    url: site.status === 'PUBLISHED' ? SITE + '/invite/' + site.slug : '', editorUrl: `/design/${site._id}`,
    replies: { yes: count('ACCEPTED'), people: replies.filter((r) => r.status === 'ACCEPTED').reduce((n, r) => n + (Number(r.guestCount) || 1), 0), maybe: count('MAYBE'), no: count('DECLINED') },
  };
}

// ---- publishing ------------------------------------------------------------------
/** The customer's private edit link. Worked out from the site, so staff can send it again without breaking the first one. */
const editToken = (invitationId) => createHmac('sha256', process.env.JWT_SECRET || '').update('website-edit:' + invitationId).digest('hex');
const slugify = (v) => String(v).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);

async function freeSlug(db, site) {
  // An address guests may already have never changes. Before that it follows the final names.
  if (site.publishedAt) return site.slug;
  const base = slugify([site.brideName, site.groomName].filter(Boolean).join('-')) || 'our-wedding';
  for (let i = 0; i < 6; i += 1) {
    const slug = i ? `${base}-${String(site._id).slice(-2 - i * 2)}` : base;
    if (!await db.collection(SITES).countDocuments({ slug, _id: { $ne: site._id } })) return slug;
  }
  return `${base}-${site._id}`;
}

export async function publishWebsite(db, invitationId, { newId, mobile = '', now = new Date() }) {
  if (!process.env.JWT_SECRET) throw new WebsiteError('Publishing is not set up on this server.');
  const check = await websiteForStaff(db, invitationId, { newId });
  if (check.missing) throw new WebsiteError('This website was deleted.');
  if (check.problems.length) throw new WebsiteError(check.problems.join(' ') + ' Open the website and fill it in first.');
  const _id = newId(invitationId), site = await db.collection(SITES).findOne({ _id }), editTokenHash = hashToken(editToken(invitationId)), slug = await freeSlug(db, site);
  // Sample photos only show how the page looks. Guests must never see them.
  await db.collection(MEDIA).deleteMany({ invitationId: _id, isAuto: true });
  if (/^[6-9]\d{9}$/.test(mobile)) await db.collection(LINKS).updateOne({ invitationId: _id }, { $set: { phone: '+91' + mobile, editTokenHash }, $setOnInsert: { invitationId: _id, verifiedAt: now } }, { upsert: true });
  await db.collection(SITES).updateOne({ _id }, { $set: { status: 'PUBLISHED', publishedAt: site.publishedAt || now, slug, guestEditTokenHash: editTokenHash, updatedAt: now } });
  return websiteForStaff(db, invitationId, { newId });
}

/** Guests see "not found" until it is published again. Nothing is deleted. */
export async function pauseWebsite(db, invitationId, { newId, now = new Date() }) {
  const { matchedCount } = await db.collection(SITES).updateOne({ _id: newId(invitationId), status: 'PUBLISHED' }, { $set: { status: 'DRAFT', updatedAt: now } });
  if (!matchedCount) throw new WebsiteError('This website is not published.');
  return websiteForStaff(db, invitationId, { newId });
}

/** The two links and the message staff send to the customer. */
export function websiteLinks(site) {
  if (site.state !== 'published') throw new WebsiteError('Publish the website first.');
  const editUrl = `${SITE}/e/${editToken(site.invitationId)}`;
  return { url: site.url, editUrl, message: `Your wedding website is ready.\n\nShare this link with your guests:\n${site.url}\n\nTo change details and see guest replies, open this private link. Please do not share it:\n${editUrl}\n\nSANJU SK Digital` };
}

/** Remember which order a website belongs to. */
export const markOrdered = (db, ids, order, { newId }) => db.collection(SITES).updateMany({ _id: { $in: ids.map((id) => newId(id)) } }, { $set: { orderNumber: order.orderNumber, orderUuid: order.orderUuid } });

/** E-Invite's own look-ups. Its schema is never pushed to the database, so they are declared here. */
export async function ensureWebsiteIndexes(db) {
  const unique = { unique: true }, filled = (field) => ({ unique: true, partialFilterExpression: { [field]: { $type: 'string' } } });
  const wanted = [[THEMES, { slug: 1 }, unique], ['einvite_templates', { themeId: 1 }], ['einvite_templates', { slug: 1 }, unique], [SITES, { slug: 1 }, unique], [SITES, { guestEditTokenHash: 1 }, { sparse: true }], [SITES, { themeId: 1 }],
    [EVENTS, { invitationId: 1 }], [MEDIA, { invitationId: 1 }], ['einvite_family_members', { invitationId: 1 }], [RSVPS, { invitationId: 1 }], ['einvite_guests', { invitationId: 1 }], ['einvite_guests', { inviteToken: 1 }, filled('inviteToken')],
    [LINKS, { invitationId: 1 }, unique], [LINKS, { editTokenHash: 1 }, filled('editTokenHash')], ['einvite_instagram_links', { invitationId: 1 }], ['einvite_analytics_events', { invitationId: 1 }], ['cart_items', { 'website.invitationId': 1 }, { sparse: true }]];
  const done = await Promise.allSettled(wanted.map(([name, key, options = {}]) => db.collection(name).createIndex(key, options)));
  return done.flatMap((r, i) => (r.status === 'rejected' ? [`${wanted[i][0]} ${Object.keys(wanted[i][1])}: ${r.reason?.codeName || r.reason?.name}`] : []));
}
