import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import {
  Conflict, Forbidden, createDesign, createTemplate, customerEdit, getDesign, guestKey, issueGuestToken,
  listRevisions, publishTemplate, restoreRevision, saveRevision, startPersonalization, assetInUse,
} from '../platform/designStore.js';
import { createPlatformOrder, idempotencyKey, newOrderNumber, priceOrder } from '../platform/orders.js';
import { fakeDb, withPlatformIndexes } from './helpers/fakeDb.js';
import { PHOTO, weddingCard } from './helpers/designFixture.js';

const PRODUCT = randomUUID();

async function setup() {
  const db = await withPlatformIndexes(fakeDb());
  const { templateUuid, design } = await createTemplate(db, { productUuid: PRODUCT, title: 'Royal card', document: weddingCard(), actor: 'staff-1' });
  await publishTemplate(db, { templateUuid, revisionUuid: design.revisionUuid, actor: 'staff-1' });
  return { db, templateUuid, design };
}

test('guest tokens are opaque and only their hash is used', () => {
  const token = issueGuestToken();
  assert.match(guestKey(token), /^[a-f0-9]{64}$/);
  assert.equal(guestKey('short'), null);
  assert.notEqual(guestKey(token), guestKey(issueGuestToken()));
});

test('staff revisions are insert-only, conflict-checked and restorable', async () => {
  const db = await withPlatformIndexes(fakeDb());
  const created = await createDesign(db, { document: weddingCard(), owner: { kind: 'staff', id: 's1' }, actor: 's1' });
  assert.equal(created.revision, 1);
  const changed = weddingCard();
  changed.pages[0].layers[1].text = 'Second';
  const r2 = await saveRevision(db, { designUuid: created.designUuid, expectedRevision: 1, document: changed, actor: 's1' });
  assert.equal(r2.revision, 2);
  await assert.rejects(saveRevision(db, { designUuid: created.designUuid, expectedRevision: 1, document: changed, actor: 's2' }), Conflict);
  // Autosave of an unchanged document makes no new revision.
  const same = await saveRevision(db, { designUuid: created.designUuid, expectedRevision: 2, document: changed, actor: 's1', source: 'autosave' });
  assert.equal(same.revision, 2);
  const restored = await restoreRevision(db, { designUuid: created.designUuid, revisionUuid: created.revisionUuid, expectedRevision: 2, actor: 's1' });
  assert.equal(restored.revision, 3);
  assert.equal(restored.document.pages[0].layers[1].text, 'Bride & Groom');
  const history = await listRevisions(db, created.designUuid);
  assert.deepEqual(history.map(r => r.revision), [3, 2, 1]);
  assert.equal(history[0].source, 'restore');
  assert.ok(await assetInUse(db, PHOTO));
  assert.equal(await assetInUse(db, randomUUID()), false);
});

test('templates need a customer-editable layer before publishing', async () => {
  const db = await withPlatformIndexes(fakeDb());
  const locked = weddingCard();
  delete locked.pages[0].layers[1].customer;
  const { templateUuid, design } = await createTemplate(db, { productUuid: PRODUCT, title: 'x', document: locked, actor: 's' });
  await assert.rejects(publishTemplate(db, { templateUuid, revisionUuid: design.revisionUuid, actor: 's' }), /customer-editable/);
});

test('customer drafts belong to one browser and stay template + permitted edits', async () => {
  const { db } = await setup();
  const mine = guestKey(issueGuestToken()), theirs = guestKey(issueGuestToken());
  const draft = await startPersonalization(db, { productUuid: PRODUCT, guest: mine });
  assert.equal(draft.fields.length, 1);
  await assert.rejects(getDesign(db, draft.designUuid, { guest: theirs }), Forbidden);
  await assert.rejects(customerEdit(db, { designUuid: draft.designUuid, guest: theirs, expectedRevision: 1, edits: { names: { text: 'x' } } }), Forbidden);

  const r2 = await customerEdit(db, { designUuid: draft.designUuid, guest: mine, expectedRevision: 1, edits: { names: { text: 'Asha & Ravi' } } });
  const r3 = await customerEdit(db, { designUuid: draft.designUuid, guest: mine, expectedRevision: 2, edits: { names: { fill: '#7a1f5c' } } });
  const names = r3.document.pages[0].layers[1];
  assert.equal(names.text, 'Asha & Ravi'); // earlier edit kept
  assert.equal(names.fill, '#7a1f5c');
  assert.equal(r2.revision + 1, r3.revision);
  await assert.rejects(customerEdit(db, { designUuid: draft.designUuid, guest: mine, expectedRevision: 3, edits: { logo: { image: PHOTO } } }), /cannot be changed/);
});

test('editing a template never changes drafts already started from it', async () => {
  const { db, design } = await setup();
  const guest = guestKey(issueGuestToken());
  const draft = await startPersonalization(db, { productUuid: PRODUCT, guest });
  const newer = weddingCard();
  newer.pages[0].background.color = '#000000';
  await saveRevision(db, { designUuid: design.designUuid, expectedRevision: 1, document: newer, actor: 'staff-1' });
  const after = await customerEdit(db, { designUuid: draft.designUuid, guest, expectedRevision: 1, edits: { names: { text: 'A & B' } } });
  assert.equal(after.document.pages[0].background.color, '#fdf7ff');
});

test('order numbers are readable and well-formed', () => {
  assert.match(newOrderNumber(new Date('2026-12-11T00:00:00Z')), /^SK-261211-[A-HJKMNP-Z2-9]{5}$/);
});

test('prices come from the server: variant slabs or listing pricing', () => {
  const listing = { price: 10, quantityPricing: [], productMaster: { kind: 'physical', variants: [
    { code: 'A5', name: 'A5', active: true, pricing: [{ minQty: 1, maxQty: 99, unitPricePaise: 2500 }, { minQty: 100, maxQty: null, unitPricePaise: 1800 }] },
  ] } };
  assert.deepEqual(priceOrder(listing, { variantCode: 'A5', quantity: 150 }).amountPaise, 270000);
  assert.equal(priceOrder(listing, { quantity: 3 }).amountPaise, 3000);
  assert.throws(() => priceOrder(listing, { variantCode: 'XX', quantity: 1 }), /available option/);
  assert.throws(() => priceOrder(listing, { quantity: 0 }), /valid quantity/);
});

function orderDeps(db, listing) {
  const orders = [];
  return {
    db,
    orders,
    findProduct: async uuid => (uuid === listing.productUuid ? listing : null),
    findByIdempotency: async key => orders.find(o => o.idempotencyKey === key) ?? null,
    insertOrder: async doc => {
      if (orders.some(o => o.idempotencyKey === doc.idempotencyKey)) throw Object.assign(new Error('dup'), { code: 11000 });
      orders.push(doc);
      return doc;
    },
  };
}

test('orders save the exact design snapshot, are retry-safe and lock the draft', async () => {
  const { db } = await setup();
  const token = issueGuestToken(), guest = guestKey(token);
  const draft = await startPersonalization(db, { productUuid: PRODUCT, guest });
  const edited = await customerEdit(db, { designUuid: draft.designUuid, guest, expectedRevision: 1, edits: { names: { text: 'Asha & Ravi' } } });
  const listing = { _id: 'L1', productUuid: PRODUCT, title: 'Royal card', price: 12, quantityPricing: [], productMaster: { kind: 'physical', variants: [] } };
  const deps = orderDeps(db, listing);
  const input = { attemptId: 'attempt-0123456789', productUuid: PRODUCT, designUuid: draft.designUuid, quantity: 100, customer: { name: 'Asha', phone: '9876543210' }, deliveryMethod: 'pickup' };

  const first = await createPlatformOrder(deps, { guest, input });
  assert.equal(first.replayed, false);
  assert.equal(first.order.designRevisionUuid, edited.revisionUuid);
  assert.equal(first.order.amountPaise, 120000);
  assert.equal(first.order.artworkStatus, 'awaiting_approval');
  assert.match(first.trackingToken, /^[a-f0-9]{64}$/);
  assert.equal(db.collection('order_events').docs.length, 1);

  const retry = await createPlatformOrder(deps, { guest, input });
  assert.equal(retry.replayed, true);
  assert.equal(deps.orders.length, 1);

  // The ordered revision can no longer be edited.
  await assert.rejects(customerEdit(db, { designUuid: draft.designUuid, guest, expectedRevision: 2, edits: { names: { text: 'changed' } } }), /already part of an order/);
  // Another attempt cannot reuse the locked draft.
  await assert.rejects(createPlatformOrder(deps, { guest, input: { ...input, attemptId: 'attempt-another-0001' } }), /already part of an order/);
  // Another browser cannot order someone else's design.
  await assert.rejects(createPlatformOrder(deps, { guest: guestKey(issueGuestToken()), input: { ...input, attemptId: 'attempt-other-browser' } }), Forbidden);
});

test('digital products are delivered digitally and need no address', async () => {
  const db = await withPlatformIndexes(fakeDb());
  const listing = { _id: 'L2', productUuid: randomUUID(), title: 'Wedding PDF', price: 499, quantityPricing: [], productMaster: { kind: 'digital', variants: [] } };
  const deps = orderDeps(db, listing);
  const guest = guestKey(issueGuestToken());
  const { order } = await createPlatformOrder(deps, { guest, input: { attemptId: 'digital-attempt-0001', productUuid: listing.productUuid, quantity: 1, customer: { name: 'Ravi', phone: '9123456780' }, deliveryMethod: 'courier' } });
  assert.equal(order.deliveryMethod, 'digital');
  assert.equal(order.productKind, 'digital');
});

test('idempotency keys are scoped per browser and validated', () => {
  assert.notEqual(idempotencyKey('a', 'attempt-0123456789'), idempotencyKey('b', 'attempt-0123456789'));
  assert.throws(() => idempotencyKey('a', 'x'), /attempt id/);
});
