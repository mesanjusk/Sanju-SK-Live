import assert from 'node:assert/strict';
import test from 'node:test';
import { isWorkspaceAccountActive, createWorkspaceLogin, createWorkspaceSessionVerifier } from '../utils/workspaceAuthentication.js';

const credentials = { User_name: 'staff-login', Password: 'fixture-password' };
const user = { _id: 'fixture-id', User_name: credentials.User_name, Password: 'scrypt$fixture', role: 'staff' };
function response() {
  return {
    statusCode: 200, headers: {},
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
    set(key, value) { this.headers[key] = value; return this; },
  };
}

test('explicitly inactive or malformed activity flags are disabled; true and missing legacy fields work', () => {
  assert.equal(isWorkspaceAccountActive(undefined), false);
  assert.equal(isWorkspaceAccountActive({}), true);
  assert.equal(isWorkspaceAccountActive({ isActive: true }), true);
  for (const isActive of [false, null, 'false', 1, {}]) {
    assert.equal(isWorkspaceAccountActive({ isActive }), false);
  }
});

test('login blocks inactive accounts without upgrading their passwords or minting a token', async () => {
  let current = { ...user, Password: 'legacy-fixture', isActive: false };
  let verifies = 0, upgrades = 0, mints = 0;
  const login = createWorkspaceLogin({
    findAccount: async () => current,
    checkPassword: () => (++verifies, true),
    upgradeLegacyPassword: async () => (++upgrades, true),
    mintToken: claims => { mints++; assert.equal(claims.role, 'staff'); return 'fixture-token'; },
    logFailure: () => {},
  });
  const disabled = await login({body:credentials}, response());
  assert.deepEqual(disabled.body, {status:'invalid',message:'Invalid credentials.'});
  assert.equal(disabled.headers['Cache-Control'], 'private, no-store');
  assert.deepEqual([verifies, upgrades, mints], [0,0,0]);

  current = { ...user, Password: 'legacy-fixture' };
  const legacy = await login({body:credentials}, response());
  assert.equal(legacy.body.status, 'exist');
  assert.equal(legacy.body.token, 'fixture-token');
  assert.deepEqual([verifies, upgrades, mints], [1,1,1]);

  current = { ...user, isActive: true };
  assert.equal((await login({body:credentials}, response())).body.status, 'exist');
  assert.deepEqual([verifies, upgrades, mints], [2,1,2]);
});

test('a legacy password upgrade that no longer matches does not mint a credential', async () => {
  const login = createWorkspaceLogin({
    findAccount: async () => ({ ...user, Password: 'legacy-fixture' }),
    checkPassword: () => true,
    upgradeLegacyPassword: async () => false,
    mintToken: () => assert.fail('an unavailable legacy account must not receive a token'),
    logFailure: () => {},
  });
  assert.equal((await login({body:credentials}, response())).body.status, 'invalid');
});

test('session verification rejects a bearer after its account is disabled without trusting saved token claims', async () => {
  let current = { ...user };
  let reached = 0;
  const request = () => ({ headers: { authorization: 'Bearer fixture-token' } });
  const verify = createWorkspaceSessionVerifier({
    configured: () => true,
    verifyBearer: () => ({ id: user._id, role: 'admin', permissions: { canManageUsers: true } }),
    isAccountId: id => id === user._id,
    readAccount: async () => current,
  });
  const legacy = request();
  await verify(legacy, response(), () => reached++);
  assert.equal(reached, 1);
  assert.equal(legacy.user.role, 'staff');
  assert.equal(legacy.user.permissions.canManageUsers, false);

  current = { ...user, isActive: false };
  const disabled = request(), rejected = response();
  await verify(disabled, rejected, () => reached++);
  assert.equal(reached, 1);
  assert.equal(rejected.statusCode, 401);
  assert.equal(disabled.user, undefined);
});

test('studio or Calendar-purpose tokens cannot be used as storefront bearer tokens', async () => {
  let reads = 0;
  const verify = createWorkspaceSessionVerifier({
    configured: () => true,
    verifyBearer: () => ({ id: user._id, aud: 'sk-calendar', purpose: 'calendar-admin' }),
    isAccountId: id => id === user._id,
    readAccount: async () => (++reads, user),
  });
  const result = response();
  await verify({headers:{authorization:'Bearer fixture-token'}},result,()=>assert.fail('scoped token accepted'));
  assert.equal(result.statusCode, 401);
  assert.equal(reads, 0);
});
