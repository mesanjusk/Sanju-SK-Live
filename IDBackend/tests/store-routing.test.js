import test from 'node:test';
import assert from 'node:assert/strict';
import { storeRequestTarget, opensOnlineCheckout } from '../../unified/store-routing.mjs';

test('forwards storefront requests without consuming Einvite or Calendar paths', () => {
  assert.equal(storeRequestTarget('/_sk-store/api/listings?limit=10'), '/api/listings?limit=10');
  assert.equal(storeRequestTarget('/_sk-store/api/analytics/track'), '/api/analytics/track');
  assert.equal(storeRequestTarget('/api/analytics/track'), null);
  assert.equal(storeRequestTarget('/calendar/api/customer/artwork'), null);
  assert.equal(storeRequestTarget('/_sk-store/admin'), null);
  assert.equal(storeRequestTarget('/sitemap.xml'), '/sitemap.xml');
  assert.equal(storeRequestTarget('/feeds/google-merchant.xml?test=1'), '/feeds/google-merchant.xml?test=1');
  assert.equal(storeRequestTarget('/robots.txt'), null);
  assert.equal(storeRequestTarget('/sitemap-images.xml'), '/sitemap-images.xml');
  assert.equal(storeRequestTarget('/quotation/abcdefghijklmnopqrstuvwx'), '/api/storefront/quotations/abcdefghijklmnopqrstuvwx.pdf');
  assert.equal(storeRequestTarget('/quotation/../api/leads'), null);
});

test('closes new checkout while preserving historical provider routes', () => {
  assert.equal(opensOnlineCheckout('/api/orders/checkout?source=website', 'POST'), true);
  assert.equal(opensOnlineCheckout('/api/stripe/checkout/', 'POST'), true);
  assert.equal(opensOnlineCheckout('/api/orders/webhook', 'POST'), false);
  assert.equal(opensOnlineCheckout('/api/orders/verify', 'POST'), false);
  assert.equal(opensOnlineCheckout('/api/orders/enquiries', 'POST'), false);
  assert.equal(opensOnlineCheckout('/api/stripe/webhook', 'POST'), false);
});
