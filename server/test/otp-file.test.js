const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createOtpFileStore } = require('../src/utils/otp-file');

async function fixture(t) {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'smart-bank-otp-test-'));
  const store = createOtpFileStore(folder);
  t.after(async () => {
    for (const name of await fs.readdir(folder)) await fs.unlink(path.join(folder, name));
    await fs.rmdir(folder);
  });
  return store;
}

test('concurrent OTP deliveries remain separate and consumption removes only its file', async (t) => {
  const store = await fixture(t);
  const records = Array.from({ length: 12 }, (_, i) => ({
    purpose: i % 2 ? 'transfer' : 'password-reset', requestId: i + 1,
    otpHash: String(i).padStart(64, '0'), otp: '123456', expiresAt: new Date(Date.now() + 60000)
  }));
  const files = await Promise.all(records.map(record => store.save(record)));
  assert.equal(new Set(files).size, records.length);
  for (const [i, file] of files.entries()) {
    const saved = JSON.parse(await fs.readFile(file, 'utf8'));
    assert.equal(saved.purpose, records[i].purpose);
    assert.equal(saved.otp, '123456');
    assert.equal(saved.requestId, records[i].requestId);
  }
  await store.remove(records[0].purpose, records[0].requestId, records[0].otpHash);
  assert.equal((await fs.readdir(store.directory)).length, 11);
  await assert.rejects(fs.access(files[0]), { code: 'ENOENT' });
  for (const record of records) await store.remove(record.purpose, record.requestId, record.otpHash);
});

test('cleanup after restart removes expired entries and preserves current entries', async (t) => {
  const store = await fixture(t);
  const expiredName = `transfer-1-${'a'.repeat(64)}.json`;
  await fs.writeFile(path.join(store.directory, expiredName), JSON.stringify({ expiresAt: new Date(0) }));
  const current = { purpose: 'transfer', requestId: 2, otpHash: 'b'.repeat(64), otp: '234567', expiresAt: new Date(Date.now() + 60000) };
  const file = await store.save(current);
  await createOtpFileStore(store.directory).cleanupExpired();
  assert.deepEqual(await fs.readdir(store.directory), [path.basename(file)]);
  await store.remove(current.purpose, current.requestId, current.otpHash);
});

test('expired codes and unsafe file identifiers cannot be saved', async (t) => {
  const store = await fixture(t);
  const record = { purpose: 'transfer', requestId: 1, otpHash: 'a'.repeat(64), otp: '123456', expiresAt: new Date(0) };
  await assert.rejects(store.save(record), /current six-digit/);
  await assert.rejects(store.save({ ...record, expiresAt: new Date(Date.now() + 60000), requestId: '../../escape' }), /identifier/);
  assert.deepEqual(await fs.readdir(store.directory), []);
});

test('filesystem failure is reported instead of claiming OTP delivery succeeded', async (t) => {
  const store = await fixture(t);
  const blocker = path.join(store.directory, 'not-a-directory');
  await fs.writeFile(blocker, '');
  await assert.rejects(createOtpFileStore(blocker).save({
    purpose: 'transfer', requestId: 1, otpHash: 'a'.repeat(64), otp: '123456', expiresAt: new Date(Date.now() + 60000)
  }));
});

test('expiry timer removes an unused OTP without another request', async (t) => {
  const store = await fixture(t);
  const file = await store.save({
    purpose: 'transfer', requestId: 1, otpHash: 'a'.repeat(64), otp: '123456', expiresAt: new Date(Date.now() + 100)
  });
  await new Promise(resolve => setTimeout(resolve, 250));
  await assert.rejects(fs.access(file), { code: 'ENOENT' });
});
