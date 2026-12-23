import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import test from 'node:test';

process.env.JWT_SECRET ||= 'fixture-signing-key-for-tests-only';
const { createStoreApp } = await import('../app.js');
const { default: Confi } = await import('../models/Confi.js');
const { default: Users } = await import('../models/User.js');
const { default: Message } = await import('../models/Message.js');
const { default: Conversation } = await import('../models/Conversation.js');
const { default: Lead } = await import('../models/Lead.js');
const { default: AutoReply } = await import('../models/AutoReply.js');
const { resolveRole } = await import('../utils/workspaceAuthentication.js');
const { createMessageGuard, escapeRegex } = await import('../utils/whatsappWebhook.js');
const { submittedSecrets } = await import('../utils/siteSettings.js');
const { clientAddress, isInternalCall } = await import('../platform/rateLimit.js');
const { generateToken } = await import('../utils/authMiddleware.js');

const secrets = { metaAccessToken: 'S-access', metaWebhookToken: 'S-verify', metaAppSecret: 'S-app', googleDriveRefreshToken: 'S-drive' };
const saved = () => new Confi({ name: 'SK', phone: '911', metaPhoneNumberId: '555', ...secrets });
const chain = value => ({ sort: () => Object.assign(Promise.resolve(value), { lean: async () => value?.toObject() }) });

async function withServer(run) {
  const server = createStoreApp().listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  try { await run('http://127.0.0.1:' + server.address().port); }
  finally { await new Promise(resolve => server.close(resolve)); }
}

test('visitors get contact details but never keys; the Settings screen needs permission and sees only flags', async t => {
  t.mock.method(Confi, 'find', () => chain([saved()]));
  t.mock.method(Confi, 'findOne', () => chain(saved()));
  let role = 'viewer';
  t.mock.method(Users, 'findById', () => ({ select: () => ({ lean: async () => ({ User_name: 'a', role }) }) }));
  await withServer(async base => {
    const open = await (await fetch(base + '/api/confi/GetConfiList')).text();
    assert.match(open, /"phone":"911"/);
    assert.doesNotMatch(open, /S-|meta|google/i);

    assert.equal((await fetch(base + '/api/confi/settings')).status, 401);
    const headers = { authorization: 'Bearer ' + generateToken({ id: '0'.repeat(24) }) };
    assert.equal((await fetch(base + '/api/confi/settings', { headers })).status, 403);
    assert.equal((await fetch(base + '/API/Confi/Settings/', { headers })).status, 403);
    role = 'admin';
    const admin = await (await fetch(base + '/api/confi/settings', { headers })).text();
    assert.doesNotMatch(admin, /S-/);
    assert.equal(JSON.parse(admin).result.savedSecrets.metaAppSecret, true);
  });
});

test('a blank secret box keeps the saved value', () => {
  assert.deepEqual(submittedSecrets({ metaAccessToken: '', metaWebhookToken: ' ', metaAppSecret: ' new ' }), { metaAppSecret: 'new' });
});

test('WhatsApp webhook rejects unsigned and forged messages and handles a repeat only once', async t => {
  t.mock.method(Confi, 'findOne', () => chain(saved()));
  t.mock.method(Conversation, 'findOneAndUpdate', async () => null);
  t.mock.method(Message, 'exists', async () => null);
  t.mock.method(Lead, 'findOne', () => ({ sort: async () => ({ createdAt: new Date() }) }));
  t.mock.method(AutoReply, 'find', () => ({ sort: () => Object.assign(Promise.resolve([]), { lean: async () => [] }), lean: async () => [] }));
  const created = t.mock.method(Message, 'create', async () => null);
  const payload = number => JSON.stringify({ entry: [{ changes: [{ value: { metadata: { phone_number_id: number },
    messages: [{ id: 'wamid.' + number, from: '91', type: 'text', text: { body: 'hello' } }] } }] }] });
  const sign = (body, key) => 'sha256=' + createHmac('sha256', key).update(body).digest('hex');
  await withServer(async base => {
    const send = (body, signature) => fetch(base + '/api/webhook', { method: 'POST', body,
      headers: { 'content-type': 'application/json', ...(signature && { 'x-hub-signature-256': signature }) } });
    const body = payload('555');
    assert.equal((await send(body)).status, 401);
    assert.equal((await send(body, sign(body, 'wrong'))).status, 401);
    assert.equal(created.mock.callCount(), 0);
    assert.equal((await send(body, sign(body, secrets.metaAppSecret))).status, 200);
    assert.equal((await send(body, sign(body, secrets.metaAppSecret))).status, 200);
    const other = payload('999');
    assert.equal((await send(other, sign(other, secrets.metaAppSecret))).status, 200);
    await new Promise(resolve => setTimeout(resolve, 100));
    assert.equal(created.mock.callCount(), 1);
  });
});

test('a message saved before a restart is not answered again', async () => {
  const guard = createMessageGuard({ alreadySaved: async id => id === 'old' });
  assert.equal(await guard('old'), false);
  assert.equal(await guard('new'), true);
  assert.equal(await guard('new'), false);
  assert.ok(new RegExp(escapeRegex('A (b+')).test('A (b+'));
});

test('login hides whether a username exists and stops repeated guesses per visitor', async t => {
  t.mock.method(Users, 'findOne', () => ({ lean: async () => null }));
  await withServer(async base => {
    const login = (address, name) => fetch(base + '/api/users/login', { method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': address },
      body: JSON.stringify({ User_name: name, Password: 'guess' }) });
    assert.equal((await (await login('1.1.1.1', 'owner')).json()).status, 'invalid');
    for (let i = 0; i < 9; i++) assert.equal((await login('1.1.1.1', 'owner')).status, 200);
    assert.equal((await login('1.1.1.1', ' OWNER')).status, 429);
    assert.equal((await login('2.2.2.2', 'owner')).status, 200);
  });
});

test('an account without a role is a viewer once any administrator exists', async () => {
  assert.equal(await resolveRole({}, async () => true), 'viewer');
  assert.equal(await resolveRole({}, async () => false), 'admin');
  assert.equal(await resolveRole({ role: 'sales' }, async () => false), 'sales');
  assert.equal(new Users({}).role, 'viewer');
});

test('visitors are told apart behind the proxy, and only direct local calls count as internal', () => {
  const request = headers => ({ headers, socket: { remoteAddress: '127.0.0.1' } });
  assert.equal(clientAddress(request({ 'x-forwarded-for': '9.9.9.9, 3.3.3.3' })), '3.3.3.3');
  assert.equal(isInternalCall(request({})), true);
  assert.equal(isInternalCall(request({ 'x-forwarded-for': '3.3.3.3' })), false);
});
