// Shortlists: cards a customer is considering, in one or more named lists,
// shareable with family by a private link where everyone can vote.
//
// A list belongs to the browser's guest token (the same one the cart uses)
// and to the customer once they register. Shared links carry a random token of
// which only the hash is stored; stopping sharing makes the old link useless.
// People opening a link see the list's name and cards, never who owns it.

import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { cleanText } from './attributes.js';

export class ListInputError extends Error {}
export class ListNotFound extends Error {}
export const MAX_LISTS = 12, MAX_ITEMS = 100;
const LISTS = 'shortlists', VOTES = 'shortlist_votes';
const VOTE = ['yes', 'maybe', 'no'];
const isId = (v) => /^[0-9a-f-]{36}$/.test(String(v ?? ''));
const hash = (token) => createHash('sha256').update('sk-shortlist:' + token).digest('hex');

export async function ensureShortlistIndexes(db) {
  await Promise.all([
    db.collection(LISTS).createIndex({ listUuid: 1 }, { unique: true }),
    db.collection(LISTS).createIndex({ guestKey: 1, updatedAt: -1 }),
    db.collection(LISTS).createIndex({ 'share.tokenHash': 1 }, { unique: true, partialFilterExpression: { 'share.tokenHash': { $type: 'string' } } }),
    db.collection(VOTES).createIndex({ listUuid: 1, voterKey: 1, productUuid: 1 }, { unique: true }),
  ]);
}

const ownList = async (db, guest, listUuid) => {
  const row = isId(listUuid) ? await db.collection(LISTS).findOne({ listUuid, guestKey: guest, deletedAt: null }) : null;
  if (!row) throw new ListNotFound('This list was not found.');
  return row;
};
const listName = (value) => { const v = cleanText(value, 50); if (!v) throw new ListInputError('Give the list a name.'); return v; };

async function tally(db, listUuid, voterKey) {
  const rows = await db.collection(VOTES).find({ listUuid }).limit(3000).toArray();
  const out = {};
  for (const r of rows) {
    const v = (out[r.productUuid] ||= { yes: 0, maybe: 0, no: 0, names: [], mine: '' });
    v[r.vote] += 1;
    if (r.vote === 'yes' && r.name && v.names.length < 12) v.names.push(r.name);
    if (voterKey && r.voterKey === voterKey) v.mine = r.vote;
  }
  return out;
}
const view = (row, votes) => ({ id: row.listUuid, name: row.name, items: row.items, shared: Boolean(row.share), sharedAt: row.share?.createdAt || null, updatedAt: row.updatedAt, votes });

export async function myLists(db, guest) {
  const rows = await db.collection(LISTS).find({ guestKey: guest, deletedAt: null }).sort({ createdAt: 1 }).limit(MAX_LISTS).toArray();
  return Promise.all(rows.map(async (r) => view(r, r.share ? await tally(db, r.listUuid) : {})));
}

export async function createList(db, { guest, name, items = [] }) {
  if (await db.collection(LISTS).countDocuments({ guestKey: guest, deletedAt: null }) >= MAX_LISTS) throw new ListInputError(`You can keep up to ${MAX_LISTS} lists.`);
  const now = new Date();
  const row = { listUuid: randomUUID(), guestKey: guest, name: listName(name), items: [...new Set(items.filter(isId))].slice(0, MAX_ITEMS), share: null, deletedAt: null, createdAt: now, updatedAt: now };
  await db.collection(LISTS).insertOne(row);
  return view(row, {});
}

/** The list the heart button saves to. Made on first use. */
export async function saveItem(db, { guest, listUuid, productUuid, saved, known }) {
  if (!isId(productUuid) || (saved && !known(productUuid))) throw new ListInputError('This product is not available.');
  let row = listUuid ? await ownList(db, guest, listUuid) : await db.collection(LISTS).findOne({ guestKey: guest, deletedAt: null }, { sort: { createdAt: 1 } });
  if (!row) { if (!saved) return null; return createList(db, { guest, name: 'My shortlist', items: [productUuid] }); }
  if (saved && !row.items.includes(productUuid) && row.items.length >= MAX_ITEMS) throw new ListInputError(`A list can hold ${MAX_ITEMS} cards. Start another list.`);
  await db.collection(LISTS).updateOne({ listUuid: row.listUuid, guestKey: guest }, { $set: { updatedAt: new Date() }, ...(saved ? { $addToSet: { items: productUuid } } : { $pull: { items: productUuid } }) });
  row = await ownList(db, guest, row.listUuid);
  return view(row, row.share ? await tally(db, row.listUuid) : {});
}

export async function renameList(db, { guest, listUuid, name }) {
  const row = await ownList(db, guest, listUuid);
  await db.collection(LISTS).updateOne({ listUuid: row.listUuid }, { $set: { name: listName(name), updatedAt: new Date() } });
  return view({ ...row, name: listName(name) }, {});
}
export async function removeList(db, { guest, listUuid }) {
  const row = await ownList(db, guest, listUuid);
  await db.collection(LISTS).updateOne({ listUuid: row.listUuid }, { $set: { deletedAt: new Date(), share: null } });
}

/** A new link every time, so an old one can always be cut off. */
export async function shareList(db, { guest, listUuid }) {
  const row = await ownList(db, guest, listUuid);
  if (!row.items.length) throw new ListInputError('Add a card before sharing the list.');
  const token = randomBytes(18).toString('base64url');
  await db.collection(LISTS).updateOne({ listUuid: row.listUuid }, { $set: { share: { tokenHash: hash(token), createdAt: new Date() } } });
  return { token };
}
export async function stopSharing(db, { guest, listUuid }) {
  const row = await ownList(db, guest, listUuid);
  await db.collection(LISTS).updateOne({ listUuid: row.listUuid }, { $set: { share: null } });
}

const sharedRow = async (db, token) => {
  const row = /^[A-Za-z0-9_-]{24}$/.test(token || '') ? await db.collection(LISTS).findOne({ 'share.tokenHash': hash(token), deletedAt: null }) : null;
  if (!row) throw new ListNotFound('This link is no longer active. Ask for a new one.');
  return row;
};
export async function readShared(db, { token, voter }) {
  const row = await sharedRow(db, token);
  return { name: row.name, items: row.items, votes: await tally(db, row.listUuid, voter), owner: row.guestKey === voter };
}
export async function vote(db, { token, voter, name, productUuid, choice }) {
  const row = await sharedRow(db, token);
  if (!row.items.includes(productUuid)) throw new ListInputError('This card is no longer in the list.');
  const key = { listUuid: row.listUuid, voterKey: voter, productUuid };
  if (choice === '') await db.collection(VOTES).deleteOne(key);
  else if (!VOTE.includes(choice)) throw new ListInputError('Choose yes, maybe or no.');
  else await db.collection(VOTES).updateOne(key, { $set: { vote: choice, name: cleanText(name, 40), at: new Date() } }, { upsert: true });
  return tally(db, row.listUuid, voter);
}
