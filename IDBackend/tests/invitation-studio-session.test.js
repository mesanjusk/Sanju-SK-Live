import assert from 'node:assert/strict';
import test from 'node:test';
import jwt from 'jsonwebtoken';

process.env.JWT_SECRET = 'test-only-studio-session-secret';
const { default: Users } = await import('../models/User.js');
const { default: router } = await import('../routes/pdfStudioAuth.js');

const id = '0123456789abcdef01234567';
const now = Math.floor(Date.now() / 1000);
const accountQuery = account => ({ select: () => ({ lean: async () => account }) });
const route = (method, path) => router.stack.find(layer =>
  layer.route?.path === path && layer.route.methods[method]).route.stack.map(layer => layer.handle);
function response() {
  return {
    cookies: {}, cleared: [],
    sendStatus(code) { this.status = code; return this; },
    cookie(name, token, options) { this.cookies[name] = { token, options }; return this; },
    clearCookie(name) { this.cleared.push(name); return this; },
    json(body) { this.status = 200; this.body = body; return this; },
  };
}
const bearerRequest = token => ({ get: name => name === 'authorization' && token ? 'Bearer ' + token : undefined });

test('only a verified active admin gets an invitation cookie, scoped separately from PDF and cleared on logout', async (t) => {
  const [verifyBearer, issue] = route('post', '/invitation/session');
  const [issuePdf] = route('post', '/session').slice(-1);
  const [verifyInvite] = route('post', '/invitation/verify');
  const [verifyPdf] = route('post', '/verify');
  const [logout] = route('delete', '/session');
  const query = t.mock.method(Users, 'findById', () => accountQuery({ role: 'admin', User_name: 'Workspace Admin' }));
  let request = { headers: {}, path: '/invitation/session' };
  let res = response();
  res.status = function (code) { this.status = code; return this; };
  let next = false;
  await verifyBearer(request, res, () => { next = true; });
  assert.equal(res.status, 401);
  assert.equal(next, false);

  request = { headers: { authorization: 'Bearer ' + jwt.sign({ id, exp: now + 300 }, process.env.JWT_SECRET) } };
  await verifyBearer(request, response(), () => { next = true; });
  assert.equal(next, true);
  assert.equal(request.user.role, 'admin');
  const issued = await issue(request, response());
  assert.equal(issued.status, 204);
  const { token, options } = issued.cookies.sk_invite_admin;
  assert.equal(options.httpOnly, true);
  assert.equal(options.sameSite, 'strict');
  assert.ok(options.maxAge <= 300000);
  assert.deepEqual((await verifyInvite(bearerRequest(token), response())).body, { id, name: 'Workspace Admin' });
  assert.equal((await verifyPdf(bearerRequest(token), response())).status, 401);
  const pdf = (await issuePdf(request, response())).cookies.sk_pdf_studio.token;
  assert.equal((await verifyInvite(bearerRequest(pdf), response())).status, 401);
  assert.equal((await issue({ user: { id, role: 'staff', exp: now + 300 } }, response())).status, 403);
  query.mock.mockImplementation(() => accountQuery({ role: 'admin', User_name: 'Revoked', isActive: false }));
  assert.equal((await verifyInvite(bearerRequest(token), response())).status, 403);
  assert.equal((await issue(request, response())).status, 403);
  const signedOut = logout({}, response());
  assert.equal(signedOut.status, 204);
  assert.deepEqual(signedOut.cleared, ['sk_pdf_studio', 'sk_invite_admin']);
});
