const { Router } = require('express');
const rateLimit = require('express-rate-limit');
const bcrypt = require('bcrypt');
const crypto = require('node:crypto');
const pool = require('../db');
const config = require('../config');
const {
  emailPattern,
  usernamePattern,
  normalizeEmail,
  isStrongPassword,
  parseAmountCents
} = require('../utils/validation');
const { generateFictionalAccount } = require('../utils/fictional-account');
const { createDemoOtp, createOtpSalt, hashOtp, otpMatches } = require('../utils/otp');
const emailOtp = require('../utils/email-otp');

const router = Router();
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many attempts. Try again in a few minutes.' }
});

function establishSession(req, userId) {
  return new Promise((resolve, reject) => {
    req.session.regenerate((regenerateError) => {
      if (regenerateError) return reject(regenerateError);
      req.session.userId = userId;
      req.session.save((saveError) => saveError ? reject(saveError) : resolve());
    });
  });
}

function publicUser(row) {
  return { id: row.id, username: row.username, email: row.email, fullName: row.full_name, role: row.role || 'user' };
}

router.get('/me', require('../middleware/session-user').requireUser, async (req, res, next) => {
  try {
    const [rows] = await pool.execute('SELECT id, username, email, full_name AS fullName, role FROM users WHERE id = ?', [req.session.userId]);
    if (!rows[0]) return res.status(401).json({ error: 'Session is no longer valid.' });
    return res.json({ user: rows[0] });
  } catch (error) { return next(error); }
});

router.post('/change-password', require('../middleware/session-user').requireUser, authLimiter, async (req, res, next) => {
  const { currentPassword, newPassword } = req.body;
  if (typeof currentPassword !== 'string' || currentPassword.length > 200 || !isStrongPassword(newPassword)) {
    return res.status(400).json({ error: 'Enter your current password and a strong new password.' });
  }
  try {
    const [rows] = await pool.execute('SELECT password_hash FROM users WHERE id = ?', [req.session.userId]);
    if (!rows[0] || !(await bcrypt.compare(currentPassword, rows[0].password_hash))) {
      return res.status(401).json({ error: 'Current password is incorrect.' });
    }
    const passwordHash = await bcrypt.hash(newPassword, 12);
    await pool.execute('UPDATE users SET password_hash = ? WHERE id = ?', [passwordHash, req.session.userId]);
    return res.json({ message: 'Password changed successfully.' });
  } catch (error) { return next(error); }
});

router.post('/register', authLimiter, async (req, res, next) => {
  const username = typeof req.body.username === 'string' ? req.body.username.trim() : '';
  const email = normalizeEmail(req.body.email);
  const fullName = typeof req.body.fullName === 'string' ? req.body.fullName.trim() : '';
  const password = req.body.password;
  if (!usernamePattern.test(username)) {
    return res.status(400).json({ error: 'Username must be 3–40 letters, numbers, or underscores.' });
  }
  if (!emailPattern.test(email)) return res.status(400).json({ error: 'Enter a valid email address.' });
  if (fullName.length < 2 || fullName.length > 100) {
    return res.status(400).json({ error: 'Full name must be 2–100 characters.' });
  }
  if (!isStrongPassword(password)) {
    return res.status(400).json({ error: 'Password needs 8+ characters, uppercase, lowercase, a number, and a symbol.' });
  }
  const startingCents = parseAmountCents(config.fictionalStartingBalance);
  if (!startingCents) return res.status(500).json({ error: 'Fictional balance configuration is invalid.' });

  const connection = await pool.getConnection();
  try {
    const passwordHash = await bcrypt.hash(password, 12);
    await connection.beginTransaction();
    const [insertUser] = await connection.execute(
      'INSERT INTO users (username, email, full_name, password_hash) VALUES (?, ?, ?, ?)',
      [username, email, fullName, passwordHash]
    );

    let account;
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const candidate = generateFictionalAccount();
      try {
        const [insertAccount] = await connection.execute(
          'INSERT INTO accounts (user_id, account_number, ifsc, account_type, balance, currency) VALUES (?, ?, ?, \'savings\', ?, \'INR\')',
          [insertUser.insertId, candidate.accountNumber, candidate.ifsc, config.fictionalStartingBalance]
        );
        account = { id: insertAccount.insertId, accountNumber: candidate.accountNumber, ifsc: candidate.ifsc, balance: config.fictionalStartingBalance, currency: 'INR' };
        break;
      } catch (error) {
        if (error.code !== 'ER_DUP_ENTRY' || attempt === 4) throw error;
      }
    }
    await connection.commit();
    await establishSession(req, insertUser.insertId);
    return res.status(201).json({ user: { id: insertUser.insertId, username, email, fullName, role: 'user' }, account });
  } catch (error) {
    await connection.rollback();
    if (error.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Username or email is already registered.' });
    return next(error);
  } finally {
    connection.release();
  }
});

router.post('/login', authLimiter, async (req, res, next) => {
  const email = normalizeEmail(req.body.email);
  const password = req.body.password;
  if (!emailPattern.test(email) || typeof password !== 'string' || password.length > 200) {
    return res.status(400).json({ error: 'Enter a valid email and password.' });
  }
  try {
    const [rows] = await pool.execute(
      'SELECT id, username, email, full_name, password_hash, role FROM users WHERE email = ? LIMIT 1',
      [email]
    );
    const user = rows[0];
    const matches = user ? await bcrypt.compare(password, user.password_hash) : false;
    if (!matches) return res.status(401).json({ error: 'Email or password is incorrect.' });
    await establishSession(req, user.id);
    return res.json({ user: publicUser(user) });
  } catch (error) {
    return next(error);
  }
});

router.post('/logout', (req, res, next) => {
  if (!req.session) return res.status(204).end();
  req.session.destroy((error) => {
    if (error) return next(error);
    res.clearCookie(config.sessionCookieName, {
      httpOnly: true,
      secure: config.isProduction,
      sameSite: config.isProduction ? 'none' : 'lax',
      path: '/'
    });
    return res.status(204).end();
  });
});

router.post('/reset-password/request', authLimiter, async (req, res, next) => {
  const email = normalizeEmail(req.body.email);
  if (!emailPattern.test(email)) return res.status(400).json({ error: 'Enter a valid email address.' });
  if (config.isProduction && !emailOtp.isConfigured()) {
    return res.status(503).json({ error: 'Email OTP is not configured on the server.' });
  }
  const requestId = crypto.randomBytes(32).toString('hex');
  const otp = createDemoOtp();
  const salt = createOtpSalt();
  const otpHash = hashOtp(otp, salt);
  const expiresAt = new Date(Date.now() + config.otpTtlMinutes * 60 * 1000);
  const delivery = emailOtp.isConfigured() ? 'email' : 'file';
  const response = {
    message: delivery === 'email'
      ? 'If that email is registered, a password-reset OTP has been sent to it.'
      : 'If that email is registered, a password-reset OTP has been saved in the local temporary folder. No email is sent.',
    requestId,
    delivery,
    ...(delivery === 'file' ? { otpDirectory: emailOtp.directory } : {}),
    expiresAt: expiresAt.toISOString(),
    attemptsRemaining: config.otpMaxAttempts
  };
  let connection;
  let fileSaved = false;
  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();
    const [users] = await connection.execute('SELECT id FROM users WHERE email = ? LIMIT 1 FOR UPDATE', [email]);
    if (!users[0]) { await connection.rollback(); return res.json(response); }
    const [previous] = await connection.execute('SELECT token_hash, otp_hash FROM password_reset_tokens WHERE user_id = ?', [users[0].id]);
    await connection.execute('DELETE FROM password_reset_tokens WHERE user_id = ?', [users[0].id]);
    // token_hash now holds a public random challenge ID; the OTP is hashed separately.
    await connection.execute(
      'INSERT INTO password_reset_tokens (token_hash, user_id, otp_salt, otp_hash, max_attempts, expires_at) VALUES (?, ?, ?, ?, ?, ?)',
      [requestId, users[0].id, salt, otpHash, config.otpMaxAttempts, expiresAt]
    );
    await emailOtp.deliverOtp({ to: email, purpose: 'password-reset', requestId, otpHash, otp, expiresAt });
    fileSaved = true;
    await connection.commit();
    for (const old of previous) {
      if (old.otp_hash) await emailOtp.discard('password-reset', old.token_hash, old.otp_hash);
    }
    return res.json(response);
  } catch (error) {
    if (connection) await connection.rollback();
    if (fileSaved) await emailOtp.discard('password-reset', requestId, otpHash);
    return next(error);
  } finally {
    if (connection) connection.release();
  }
});

router.post('/reset-password', authLimiter, async (req, res, next) => {
  const { requestId, otp, newPassword } = req.body;
  if (typeof requestId !== 'string' || !/^[a-f0-9]{64}$/.test(requestId)
    || typeof otp !== 'string' || !/^\d{6}$/.test(otp)) {
    return res.status(400).json({ error: 'Request a password reset and enter the 6-digit OTP.' });
  }
  if (!isStrongPassword(newPassword)) {
    return res.status(400).json({ error: 'Password needs 8+ characters, uppercase, lowercase, a number, and a symbol.' });
  }
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [tokens] = await connection.execute(
      'SELECT user_id, otp_salt, otp_hash, attempts, max_attempts FROM password_reset_tokens WHERE token_hash = ? AND used_at IS NULL AND expires_at > NOW() FOR UPDATE',
      [requestId]
    );
    const challenge = tokens[0];
    if (!challenge?.otp_hash) {
      await connection.rollback();
      return res.status(400).json({ error: 'This reset OTP is invalid, expired, or already used. Request a new OTP.' });
    }
    if (Number(challenge.attempts) >= Number(challenge.max_attempts)) {
      await connection.rollback();
      return res.status(429).json({ error: 'Too many incorrect OTP attempts. Request a new OTP.' });
    }
    if (!otpMatches(otp, challenge.otp_salt, challenge.otp_hash)) {
      await connection.execute('UPDATE password_reset_tokens SET attempts = attempts + 1 WHERE token_hash = ?', [requestId]);
      await connection.commit();
      const remaining = Number(challenge.max_attempts) - Number(challenge.attempts) - 1;
      if (remaining === 0) await emailOtp.discard('password-reset', requestId, challenge.otp_hash);
      return res.status(remaining > 0 ? 401 : 429).json({ error: remaining > 0
        ? `That OTP is incorrect. ${remaining} attempts remaining.`
        : 'Too many incorrect OTP attempts. Request a new OTP.' });
    }
    const passwordHash = await bcrypt.hash(newPassword, 12);
    await connection.execute('UPDATE users SET password_hash = ? WHERE id = ?', [passwordHash, challenge.user_id]);
    await connection.execute('UPDATE password_reset_tokens SET used_at = NOW() WHERE token_hash = ?', [requestId]);
    await connection.commit();
    await connection.execute("DELETE FROM sessions WHERE data REGEXP ?", [`"userId":${Number(challenge.user_id)}([^0-9]|$)`]).catch(() => {});
    await emailOtp.discard('password-reset', requestId, challenge.otp_hash);
    await establishSession(req, challenge.user_id);
    return res.json({ message: 'Password updated. You are now signed in.' });
  } catch (error) {
    await connection.rollback();
    return next(error);
  } finally {
    connection.release();
  }
});

module.exports = router;
