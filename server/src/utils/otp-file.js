const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');

// Keep demo delivery outside the frontend's static root, including when it is
// served by a separate development server. Never use these files to verify OTPs.
const projectId = crypto.createHash('sha256').update(path.resolve(__dirname, '../..')).digest('hex').slice(0, 12);
const directory = path.join(os.tmpdir(), `smart-bank-otps-${projectId}`);

function createOtpFileStore(folder = directory) {
  const timers = new Map();
  function filePath(purpose, requestId, otpHash) {
    if (!['password-reset', 'transfer'].includes(purpose)
      || !/^[a-f0-9-]+$/i.test(String(requestId)) || !/^[a-f0-9]{64}$/.test(otpHash)) {
      throw new Error('Invalid OTP file identifier.');
    }
    return path.join(folder, `${purpose}-${requestId}-${otpHash}.json`);
  }

  async function remove(purpose, requestId, otpHash) {
    const target = filePath(purpose, requestId, otpHash);
    clearTimeout(timers.get(target));
    timers.delete(target);
    await fs.rm(target, { force: true });
  }

  async function cleanupExpired() {
    let files;
    try { files = await fs.readdir(folder); }
    catch (error) { if (error.code === 'ENOENT') return; throw error; }
    for (const name of files) {
      if (!/^(password-reset|transfer)-[a-f0-9-]+-[a-f0-9]{64}\.json$/i.test(name)) continue;
      const target = path.join(folder, name);
      try {
        const entry = JSON.parse(await fs.readFile(target, 'utf8'));
        if (!(Date.parse(entry.expiresAt) > Date.now())) {
          await fs.rm(target, { force: true });
          clearTimeout(timers.get(target));
          timers.delete(target);
        }
      } catch (error) { if (error.code !== 'ENOENT') throw error; }
    }
  }

  async function save({ purpose, requestId, otpHash, otp, expiresAt }) {
    if (!/^\d{6}$/.test(otp) || !(new Date(expiresAt).getTime() > Date.now())) {
      throw new Error('A current six-digit OTP is required.');
    }
    await fs.mkdir(folder, { recursive: true, mode: 0o700 });
    await cleanupExpired();
    const target = filePath(purpose, requestId, otpHash);
    const entry = { purpose, requestId, otp, expiresAt: new Date(expiresAt).toISOString() };
    const staging = `${target}.${crypto.randomUUID()}.tmp`;
    try {
      await fs.writeFile(staging, `${JSON.stringify(entry, null, 2)}\n`, { mode: 0o600, flag: 'wx' });
      await fs.rename(staging, target);
    } finally {
      await fs.rm(staging, { force: true });
    }
    const timer = setTimeout(() => {
      remove(purpose, requestId, otpHash).catch(() => console.error('Could not remove an expired demo OTP file.'));
    }, Math.max(1, new Date(expiresAt).getTime() - Date.now()));
    timer.unref();
    timers.set(target, timer);
    return target;
  }

  // Cleanup failure must not turn a committed password change/transfer into an
  // apparent failure. The database remains authoritative about OTP validity.
  async function discard(purpose, requestId, otpHash) {
    try { await remove(purpose, requestId, otpHash); }
    catch { console.error('Could not remove a demo OTP file; it will be retried during cleanup.'); }
  }
  return { save, remove, discard, cleanupExpired, directory: folder };
}

module.exports = { createOtpFileStore, ...createOtpFileStore() };
