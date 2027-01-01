const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const bcrypt = require('bcrypt');
const { createOtpFileStore } = require('../src/utils/otp-file');
const { hashOtp, otpMatches } = require('../src/utils/otp');
const { readTransferInput } = require('../src/utils/transfer-input');

const config = { isProduction: false, otpTtlMinutes: 5, otpMaxAttempts: 5, mail: {} };
let queries = [];
let events = [];
let store;
const connection = {
  async beginTransaction() { events.push('begin'); },
  async commit() { events.push('commit'); },
  async rollback() { events.push('rollback'); },
  release() { events.push('release'); },
  async execute(sql, params) {
    const expected = queries.shift();
    assert.ok(expected, `Unexpected SQL: ${sql}`);
    assert.match(sql, expected.sql);
    if (expected.check) await expected.check(params);
    return [expected.rows || []];
  }
};
function stub(name, exports) {
  require.cache[require.resolve(name)] = { id: require.resolve(name), filename: require.resolve(name), loaded: true, exports };
}
stub('../src/config', config);
stub('../src/db', { getConnection: async () => connection });
stub('../src/utils/otp-file', {
  get directory() { return store.directory; },
  save: (...args) => store.save(...args), discard: (...args) => store.discard(...args)
});
const auth = require('../src/routes/auth');
const banking = require('../src/routes/banking');

async function setup(t) {
  queries = []; events = []; config.isProduction = false;
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'smart-bank-routes-test-'));
  store = createOtpFileStore(directory);
  t.after(async () => {
    for (const name of await fs.readdir(directory)) await fs.unlink(path.join(directory, name));
    await fs.rmdir(directory);
  });
}
async function call(router, route, body, headers = {}) {
  const layer = router.stack.find(item => item.route?.path === route);
  const handler = layer.route.stack.at(-1).handle;
  const result = { status: 200 };
  const res = { status(code) { result.status = code; return this; }, json(value) { result.body = value; return this; } };
  const session = { userId: 1, regenerate(cb) { cb(); }, save(cb) { cb(); } };
  await handler({ body, session, get: name => headers[name] }, res, error => { result.error = error; });
  if (result.error) throw result.error;
  assert.equal(queries.length, 0, 'All expected database operations must run');
  return result;
}
const requestId = 'a'.repeat(64);
const otp = '123456';
const salt = 'b'.repeat(32);
const otpHash = hashOtp(otp, salt);
const challenge = { user_id: 1, otp_salt: salt, otp_hash: otpHash, attempts: 0, max_attempts: 5 };

test('reset request delivers a six-digit file, stores only its hash, and removes replaced file', async (t) => {
  await setup(t);
  const oldFile = await store.save({ purpose: 'password-reset', requestId, otpHash, otp, expiresAt: new Date(Date.now() + 60000) });
  let inserted;
  queries = [
    { sql: /SELECT id FROM users.*FOR UPDATE/, rows: [{ id: 1 }] },
    { sql: /SELECT token_hash, otp_hash/, rows: [{ token_hash: requestId, otp_hash: otpHash }] },
    { sql: /DELETE FROM password_reset_tokens/ },
    { sql: /INSERT INTO password_reset_tokens/, check: params => { inserted = params; } }
  ];
  const result = await call(auth, '/reset-password/request', { email: 'demo@example.com' });
  assert.equal(result.status, 200);
  assert.equal(result.body.developmentResetToken, undefined);
  assert.equal(result.body.otp, undefined);
  assert.equal(result.body.requestId, inserted[0]);
  const files = await fs.readdir(store.directory);
  assert.equal(files.length, 1);
  const saved = JSON.parse(await fs.readFile(path.join(store.directory, files[0]), 'utf8'));
  assert.match(saved.otp, /^\d{6}$/);
  assert.equal(otpMatches(saved.otp, inserted[2], inserted[3]), true);
  assert.equal(saved.requestId, result.body.requestId);
  assert.equal(result.body.expiresAt, saved.expiresAt);
  await assert.rejects(fs.access(oldFile), { code: 'ENOENT' });
  assert.deepEqual(events, ['begin', 'commit', 'release']);
});

test('unknown reset email returns a generic response without saving a file', async (t) => {
  await setup(t);
  queries = [{ sql: /SELECT id FROM users/, rows: [] }];
  const result = await call(auth, '/reset-password/request', { email: 'unknown@example.com' });
  assert.equal(result.status, 200);
  assert.match(result.body.message, /^If that email is registered/);
  assert.match(result.body.requestId, /^[a-f0-9]{64}$/);
  assert.deepEqual(await fs.readdir(store.directory), []);
});

test('correct reset OTP changes password, consumes challenge, removes file, and replay fails', async (t) => {
  await setup(t);
  const file = await store.save({ purpose: 'password-reset', requestId, otpHash, otp, expiresAt: new Date(Date.now() + 60000) });
  queries = [
    { sql: /SELECT user_id.*used_at IS NULL AND expires_at > NOW\(\) FOR UPDATE/, rows: [challenge] },
    { sql: /UPDATE users SET password_hash/, check: async ([hash, id]) => {
      assert.equal(id, 1); assert.equal(await bcrypt.compare('NewPass123!', hash), true);
    } },
    { sql: /UPDATE password_reset_tokens SET used_at = NOW/, check: ([id]) => assert.equal(id, requestId) },
    { sql: /DELETE FROM sessions/ }
  ];
  assert.equal((await call(auth, '/reset-password', { requestId, otp, newPassword: 'NewPass123!' })).status, 200);
  await assert.rejects(fs.access(file), { code: 'ENOENT' });
  queries = [{ sql: /SELECT user_id/, rows: [] }];
  assert.equal((await call(auth, '/reset-password', { requestId, otp, newPassword: 'NewPass123!' })).status, 400);
});

test('wrong reset OTP consumes an attempt; exhaustion removes file and blocks even correct OTP', async (t) => {
  await setup(t);
  const file = await store.save({ purpose: 'password-reset', requestId, otpHash, otp, expiresAt: new Date(Date.now() + 60000) });
  for (const attempts of [0, 4, 5]) {
    queries = [{ sql: /SELECT user_id/, rows: [{ ...challenge, attempts }] }];
    if (attempts < 5) queries.push({ sql: /UPDATE password_reset_tokens SET attempts = attempts \+ 1/ });
    const result = await call(auth, '/reset-password', { requestId, otp: attempts === 5 ? otp : '000000', newPassword: 'NewPass123!' });
    assert.equal(result.status, attempts === 0 ? 401 : 429);
  }
  await assert.rejects(fs.access(file), { code: 'ENOENT' });
});

test('expired reset and legacy token submissions are rejected without changing password', async (t) => {
  await setup(t);
  queries = [{ sql: /expires_at > NOW\(\)/, rows: [] }];
  assert.equal((await call(auth, '/reset-password', { requestId, otp, newPassword: 'NewPass123!' })).status, 400);
  assert.equal((await call(auth, '/reset-password', { token: requestId, newPassword: 'NewPass123!' })).status, 400);
});

const transfer = { fromAccountId: 1, toAccountNumber: '222222222222', toIfsc: 'DEMO0000002', amount: '10.00' };
const requestHash = readTransferInput(transfer).value.requestHash;
const headers = { 'Idempotency-Key': '11111111-1111-4111-8111-111111111111' };
const accounts = [
  { id: 1, user_id: 1, account_number: '111111111111', ifsc: 'DEMO0000001', balance: '1000.00', currency: 'INR', status: 'active' },
  { id: 2, user_id: 2, account_number: transfer.toAccountNumber, ifsc: transfer.toIfsc, balance: '1000.00', currency: 'INR', status: 'active' }
];

test('transfer issuance saves a matching OTP file without exposing code in response', async (t) => {
  await setup(t);
  let inserted;
  queries = [
    { sql: /FROM transfer_requests/ },
    { sql: /FROM accounts/, rows: accounts },
    { sql: /FROM transfer_challenges/ },
    { sql: /INSERT INTO transfer_challenges/, rows: { insertId: 7 }, check: params => { inserted = params; } },
    { sql: /SELECT email FROM users/, rows: [{ email: 'demo@example.com' }] }
  ];
  const result = await call(banking, '/transfer-challenges', transfer, headers);
  assert.equal(result.status, 201);
  assert.equal(result.body.developmentOtp, undefined);
  const saved = JSON.parse(await fs.readFile(result.body.otpFile, 'utf8'));
  assert.equal(saved.purpose, 'transfer');
  assert.equal(saved.requestId, 7);
  assert.equal(otpMatches(saved.otp, inserted[3], inserted[4]), true);
  assert.equal(saved.expiresAt, result.body.expiresAt);
});

test('verified transfer commits once and cleans its OTP file', async (t) => {
  await setup(t);
  const file = await store.save({ purpose: 'transfer', requestId: 7, otpHash, otp, expiresAt: new Date(Date.now() + 60000) });
  queries = [
    { sql: /FROM transfer_requests/ },
    { sql: /FROM transfer_challenges/, rows: [{ id: 7, requestHash, otpSalt: salt, otpHash, attempts: 0, maxAttempts: 5, isCurrent: 1 }] },
    { sql: /INSERT INTO transfer_requests/ },
    { sql: /FROM accounts/, rows: accounts },
    { sql: /UPDATE accounts SET balance = balance -/ },
    { sql: /UPDATE accounts SET balance = balance \+/ },
    { sql: /INSERT INTO transactions/ },
    { sql: /SELECT balance/, rows: [{ balance: '990.00' }] },
    { sql: /UPDATE transfer_challenges SET verified_at/ },
    { sql: /UPDATE transfer_requests SET response_json/ }
  ];
  const result = await call(banking, '/transfer', { ...transfer, challengeId: 7, otp }, headers);
  assert.equal(result.status, 201);
  assert.equal(result.body.fromBalance, '990.00');
  assert.deepEqual(events, ['begin', 'commit', 'release']);
  await assert.rejects(fs.access(file), { code: 'ENOENT' });
  queries = [{ sql: /FROM transfer_requests/, rows: [{ requestHash, response: result.body }] }];
  const repeat = await call(banking, '/transfer', { ...transfer, challengeId: 7, otp }, headers);
  assert.equal(repeat.status, 200);
  assert.deepEqual(repeat.body, result.body);
});

test('expired transfer and wrong OTP at last attempt remove file without moving money', async (t) => {
  await setup(t);
  for (const isCurrent of [0, 1]) {
    const file = await store.save({ purpose: 'transfer', requestId: 7, otpHash, otp, expiresAt: new Date(Date.now() + 60000) });
    queries = [
      { sql: /FROM transfer_requests/ },
      { sql: /FROM transfer_challenges/, rows: [{ id: 7, requestHash, otpSalt: salt, otpHash, attempts: 4, maxAttempts: 5, isCurrent }] }
    ];
    if (isCurrent) queries.push({ sql: /UPDATE transfer_challenges SET attempts/ });
    const result = await call(banking, '/transfer', { ...transfer, challengeId: 7, otp: '000000' }, headers);
    assert.equal(result.status, isCurrent ? 401 : 400);
    await assert.rejects(fs.access(file), { code: 'ENOENT' });
  }
});

test('production without SMTP cannot issue OTPs', async (t) => {
  await setup(t);
  config.isProduction = true;
  assert.equal((await call(auth, '/reset-password/request', { email: 'demo@example.com' })).status, 503);
  assert.equal((await call(banking, '/transfer-challenges', transfer, headers)).status, 503);
  assert.deepEqual(await fs.readdir(store.directory), []);
});

test('resending a transfer OTP replaces its file and updates the verification hash', async (t) => {
  await setup(t);
  const oldFile = await store.save({ purpose: 'transfer', requestId: 7, otpHash, otp, expiresAt: new Date(Date.now() + 60000) });
  let updated;
  queries = [
    { sql: /FROM transfer_requests/ },
    { sql: /FROM accounts/, rows: accounts },
    { sql: /FROM transfer_challenges/, rows: [{ id: 7, requestHash, otpHash }] },
    { sql: /UPDATE transfer_challenges SET otp_salt/, check: params => { updated = params; } },
    { sql: /SELECT email FROM users/, rows: [{ email: 'demo@example.com' }] }
  ];
  const result = await call(banking, '/transfer-challenges', transfer, headers);
  assert.equal(result.status, 201);
  await assert.rejects(fs.access(oldFile), { code: 'ENOENT' });
  const saved = JSON.parse(await fs.readFile(result.body.otpFile, 'utf8'));
  assert.equal(otpMatches(saved.otp, updated[0], updated[1]), true);
  assert.equal((await fs.readdir(store.directory)).length, 1);
});

test('both issuance routes roll back when file delivery fails', async (t) => {
  await setup(t);
  store.save = async () => { throw new Error('Simulated file write failure'); };
  queries = [
    { sql: /SELECT id FROM users/, rows: [{ id: 1 }] },
    { sql: /SELECT token_hash, otp_hash/ },
    { sql: /DELETE FROM password_reset_tokens/ },
    { sql: /INSERT INTO password_reset_tokens/ }
  ];
  await assert.rejects(call(auth, '/reset-password/request', { email: 'demo@example.com' }), /file write failure/);
  assert.deepEqual(events, ['begin', 'rollback', 'release']);
  events = [];
  queries = [
    { sql: /FROM transfer_requests/ },
    { sql: /FROM accounts/, rows: accounts },
    { sql: /FROM transfer_challenges/ },
    { sql: /INSERT INTO transfer_challenges/, rows: { insertId: 7 } },
    { sql: /SELECT email FROM users/, rows: [{ email: 'demo@example.com' }] }
  ];
  await assert.rejects(call(banking, '/transfer-challenges', transfer, headers), /file write failure/);
  assert.deepEqual(events, ['begin', 'rollback', 'release']);
  assert.deepEqual(await fs.readdir(store.directory), []);
});

test('a failed database commit removes a newly delivered OTP file', async (t) => {
  await setup(t);
  const originalCommit = connection.commit;
  connection.commit = async () => { throw new Error('Simulated commit failure'); };
  t.after(() => { connection.commit = originalCommit; });
  queries = [
    { sql: /FROM transfer_requests/ },
    { sql: /FROM accounts/, rows: accounts },
    { sql: /FROM transfer_challenges/ },
    { sql: /INSERT INTO transfer_challenges/, rows: { insertId: 7 } },
    { sql: /SELECT email FROM users/, rows: [{ email: 'demo@example.com' }] }
  ];
  await assert.rejects(call(banking, '/transfer-challenges', transfer, headers), /commit failure/);
  assert.deepEqual(await fs.readdir(store.directory), []);
});
