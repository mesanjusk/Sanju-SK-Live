import assert from 'node:assert/strict';
import test from 'node:test';
import { createStudioSessionHandlers } from '../utils/studioSessions.js';

const id = '0123456789abcdef01234567';
function response() {
  return {
    cookies: {}, cleared: [], clearOptions: {},
    sendStatus(code) { this.status = code; return this; },
    cookie(name, token, options) { this.cookies[name] = { token, options }; return this; },
    clearCookie(name, options) { this.cleared.push(name); this.clearOptions[name] = options; return this; },
    json(body) { this.status = 200; this.body = body; return this; },
  };
}
const bearerRequest = token => ({
  get: name => name === 'authorization' && token ? 'Bearer ' + token : undefined,
});

test('studio sessions check active accounts and scoped grants, expire, are scope-separated and are cleared on logout', async () => {
  let now = 1000;
  let account = { role: 'admin', User_name: 'Workspace Admin' };
  const tokens = new Map();
  const jwt = {
    sign(claims, secret, options) {
      assert.equal(secret, 'test-secret');
      assert.equal(options.algorithm, 'HS256');
      const token = 'signed-' + tokens.size;
      tokens.set(token, { ...claims, sub: options.subject, aud: options.audience, iss: options.issuer });
      return token;
    },
    verify(token, secret, options) {
      assert.equal(secret, 'test-secret');
      assert.deepEqual(options.algorithms, ['HS256']);
      const claims = tokens.get(token);
      if (!claims || claims.exp <= now || claims.aud !== options.audience || claims.iss !== options.issuer) {
        throw Error('invalid token');
      }
      return claims;
    },
  };
  const { issueInvitation, verifyInvitation, issuePdf, verifyPdf, issueCalendarReview, verifyCalendarReview, clear } = createStudioSessionHandlers({
    jwt, getSecret: () => 'test-secret', isAccountId: value => value === id,
    readAccount: async () => account, secure: true, nowSeconds: () => now,
  });

  assert.equal((await verifyInvitation(bearerRequest(), response())).status, 401);
  assert.equal((await verifyInvitation(bearerRequest('forged'), response())).status, 401);
  const request = { user: { id, role: 'admin', exp: now + 300 } };
  const issued = await issueInvitation(request, response());
  assert.equal(issued.status, 204);
  const { token, options } = issued.cookies.sk_invite_admin;
  assert.deepEqual(options, { httpOnly: true, sameSite: 'strict', secure: true, path: '/', maxAge: 300000 });
  assert.deepEqual((await verifyInvitation(bearerRequest(token), response())).body, { id, name: 'Workspace Admin' });
  assert.equal((await verifyPdf(bearerRequest(token), response())).status, 401);
  const pdfToken = (await issuePdf(request, response())).cookies.sk_pdf_studio.token;
  assert.equal((await verifyInvitation(bearerRequest(pdfToken), response())).status, 401);
  for (const role of ['manager', 'staff']) {
    account = { role, User_name: 'Designer', permissions: { canManageInvitationStudio: true } };
    const delegated = await issueInvitation(request, response());
    assert.equal(delegated.status, 204);
    const delegatedToken = delegated.cookies.sk_invite_admin.token;
    assert.equal((await issuePdf(request, response())).status, 403);
    assert.equal((await verifyInvitation(bearerRequest(delegatedToken), response())).status, 200);

    account.permissions = { canManageWeddingPdfStudio: true };
    assert.equal((await issueInvitation(request, response())).status, 403);
    assert.equal((await verifyInvitation(bearerRequest(delegatedToken), response())).status, 403);
    const delegatedPdf = await issuePdf(request, response());
    assert.equal(delegatedPdf.status, 204);
    assert.equal((await verifyPdf(bearerRequest(delegatedPdf.cookies.sk_pdf_studio.token), response())).status, 200);
    account.isActive = false;
    assert.equal((await verifyPdf(bearerRequest(delegatedPdf.cookies.sk_pdf_studio.token), response())).status, 403);
  }
  for (const role of ['viewer', 'sales']) {
    account = { role, User_name: 'Restricted', permissions: { canManageInvitationStudio: true, canManageWeddingPdfStudio: true } };
    assert.equal((await issueInvitation(request, response())).status, 403);
    assert.equal((await issuePdf(request, response())).status, 403);
  }
  account = { role: 'admin', User_name: 'Revoked', isActive: false };
  assert.equal((await verifyInvitation(bearerRequest(token), response())).status, 403);
  assert.equal((await issueInvitation(request, response())).status, 403);
  account = { role: 'admin', User_name: 'Workspace Admin' };
  now += 300;
  assert.equal((await verifyInvitation(bearerRequest(token), response())).status, 401);
  assert.equal((await issueInvitation(request, response())).status, 401);
  account = { role: 'staff', permissions: { canReviewCalendarArtwork: true } };
  const freshStaff = { user: { id, role: 'staff', exp: now + 300 } };
  const calendarIssued = await issueCalendarReview(freshStaff, response());
  assert.equal(calendarIssued.status, 204);
  const calendarCookie = calendarIssued.cookies.sk_calendar_artwork_review.token;
  assert.deepEqual((await verifyCalendarReview(bearerRequest(calendarCookie), response())).body, { ok: true });
  assert.equal((await issueInvitation(freshStaff, response())).status, 403);
  assert.equal((await issuePdf(freshStaff, response())).status, 403);
  // Prove the fresh scoped token cannot authorize either other studio.
  assert.equal((await verifyInvitation(bearerRequest(calendarCookie), response())).status, 401);
  assert.equal((await verifyPdf(bearerRequest(calendarCookie), response())).status, 401);
  assert.equal(tokens.get(calendarCookie).aud, 'calendar-artwork-review');
  assert.notEqual(tokens.get(calendarCookie).aud, 'sk-calendar');
  account.permissions = {};
  assert.equal((await verifyCalendarReview(bearerRequest(calendarCookie), response())).status, 403);
  const signedOut = clear({}, response());
  assert.equal(signedOut.status, 204);
  // Match the path and transport attributes used by the embedded Calendar SSO cookie.
  assert.deepEqual(signedOut.clearOptions.sk_admin, { httpOnly:true, sameSite:'strict', secure:true, path:'/' });
  assert.deepEqual(signedOut.cleared, ['sk_pdf_studio', 'sk_invite_admin', 'sk_calendar_artwork_review', 'sk_admin']);
});
