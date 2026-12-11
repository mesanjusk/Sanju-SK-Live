// Customer photos for personalisation.
//
// A customer's photo is stored as a *private* asset owned by their browser
// session (guest key) and tied to one design. Private assets never appear in
// the staff media library (which lists public assets only) and are resolved
// to URLs only for the owning session or for staff working on that design.

import { randomUUID } from 'node:crypto';
import { Conflict, NotFound, assertGuestOwns, isUuid } from './designStore.js';

const ASSETS = 'assets';
const DESIGNS = 'design_documents';
export const CUSTOMER_PHOTO_TYPES = Object.freeze(['image/jpeg', 'image/png', 'image/webp']);
export const CUSTOMER_PHOTO_MAX_BYTES = 10 * 1024 * 1024;
export const MAX_PHOTOS_PER_DESIGN = 20;

const view = a => ({ assetUuid: a.assetUuid, url: a.originalUrl, width: a.width, height: a.height, format: a.format, resourceType: a.resourceType, name: a.name ?? '' });

async function ownedHead(db, designUuid, guest) {
  if (!isUuid(designUuid)) throw new NotFound('Design not found.');
  const head = await db.collection(DESIGNS).findOne({ designUuid });
  if (!head) throw new NotFound('Design not found.');
  assertGuestOwns(head, guest);
  if (head.lockedForOrder) throw new Conflict('This design is already part of an order.');
  return head;
}

/** Check a design can take another photo before anything is uploaded. */
export async function assertCanAddPhoto(db, { designUuid, guest }) {
  const head = await ownedHead(db, designUuid, guest);
  const count = await db.collection(ASSETS).countDocuments({ designUuid: head.designUuid, ownerKind: 'guest', ownerId: guest });
  if (count >= MAX_PHOTOS_PER_DESIGN) throw new Conflict('This design already has ' + MAX_PHOTOS_PER_DESIGN + ' photos. Remove some by replacing them, or contact us.');
  return head;
}

/** Validate a Cloudinary upload result for a customer photo. */
export function customerUploadRecord(upload, { guest, designUuid, name = '' }) {
  if (!upload?.public_id || !upload?.secure_url || !upload?.asset_id || upload.resource_type !== 'image' || upload.type !== 'upload') {
    throw new Error('Invalid customer photo upload metadata.');
  }
  const url = new URL(upload.secure_url);
  if (url.protocol !== 'https:' || url.hostname !== 'res.cloudinary.com' || !/^\/[\w-]+\/image\/upload\//.test(url.pathname) || url.username || url.password) {
    throw new Error('Invalid Cloudinary delivery URL.');
  }
  return {
    _id: 'customer:' + randomUUID(),
    assetUuid: randomUUID(),
    provider: 'cloudinary',
    providerAssetId: upload.asset_id,
    publicId: upload.public_id,
    version: upload.version,
    originalUrl: url.href,
    resourceType: 'image',
    visibility: 'private',
    status: 'active',
    ownerKind: 'guest',
    ownerId: guest,
    designUuid,
    name: String(name).replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 120),
    width: upload.width,
    height: upload.height,
    bytes: upload.bytes,
    format: upload.format,
    source: 'customer',
    createdAt: new Date(),
  };
}

/**
 * Store a customer photo. `upload(buffer)` sends the bytes to the media
 * provider (injected so tests need no network) and returns its result.
 */
export async function saveCustomerPhoto(db, { designUuid, guest, buffer, mimetype, name, upload }) {
  if (!CUSTOMER_PHOTO_TYPES.includes(mimetype)) throw new Conflict('Upload a JPG, PNG or WebP photo.');
  if (!buffer?.length || buffer.length > CUSTOMER_PHOTO_MAX_BYTES) throw new Conflict('Photos must be 10 MB or smaller.');
  const head = await assertCanAddPhoto(db, { designUuid, guest });
  const record = customerUploadRecord(await upload(buffer), { guest, designUuid: head.designUuid, name });
  await db.collection(ASSETS).insertOne(record);
  return view(record);
}

/** Which of these asset UUIDs this guest uploaded (for customer image edits). */
export async function ownedAssetUuids(db, guest, uuids) {
  const wanted = [...new Set(uuids)].filter(isUuid);
  if (!guest || !wanted.length) return [];
  const rows = await db.collection(ASSETS)
    .find({ assetUuid: { $in: wanted }, ownerKind: 'guest', ownerId: guest, status: 'active' }, { projection: { _id: 0, assetUuid: 1 } })
    .toArray();
  return rows.map(r => r.assetUuid);
}

/** Image UUIDs named in customer edits. */
export function editedImageUuids(edits) {
  if (!edits || typeof edits !== 'object') return [];
  return Object.values(edits).map(change => change?.image).filter(v => typeof v === 'string');
}

/**
 * Delivery URLs for every asset in a design's current revision: public
 * assets plus private photos uploaded by the design's own owner.
 */
export async function designAssets(db, head) {
  const uuids = head.assetUuids ?? [];
  if (!uuids.length) return [];
  const rows = await db.collection(ASSETS).find({
    assetUuid: { $in: uuids },
    status: 'active',
    $or: [{ visibility: 'public' }, { visibility: 'private', ownerKind: head.ownerKind, ownerId: head.ownerId }],
  }).toArray();
  return rows.map(view);
}
