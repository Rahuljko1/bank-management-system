const nodemailer = require('nodemailer');
const config = require('../config');
const otpFiles = require('./otp-file');

let transporter;
function isConfigured() {
  return Boolean(config.mail.user && config.mail.pass
    && !config.mail.user.startsWith('your-')
    && !config.mail.pass.startsWith('your-'));
}
function getTransporter() {
  if (!isConfigured()) return null;
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: config.mail.host,
      port: config.mail.port,
      secure: config.mail.secure,
      auth: { user: config.mail.user, pass: config.mail.pass }
    });
  }
  return transporter;
}
async function deliverOtp({ to, purpose, requestId, otpHash, otp, expiresAt }) {
  const mailer = getTransporter();
  if (mailer) {
    const label = purpose === 'transfer' ? 'transfer' : 'password reset';
    const expiry = new Date(expiresAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' });
    await mailer.sendMail({
      from: `"Smart Bank" <${config.mail.from || config.mail.user}>`,
      to,
      subject: `${otp} is your Smart Bank ${label} OTP`,
      text: `SMART BANK\n\nYour ${label} OTP is:\n\n${otp}\n\nValid till ${expiry} IST. Do not share this OTP with anyone. Smart Bank will never ask for it.`,
      html: `<div style="margin:0;padding:24px;background:#eef3fb;font-family:Arial,sans-serif;color:#14213d"><div style="max-width:520px;margin:auto;background:#ffffff;border-radius:18px;overflow:hidden;border:1px solid #d7e2f2"><div style="background:linear-gradient(135deg,#0b3b8f,#0aa6a6);padding:26px 28px;color:#fff"><div style="font-size:26px;font-weight:800;letter-spacing:.5px">Smart Bank</div><div style="font-size:13px;opacity:.9;margin-top:4px">Smart Banking Management System</div></div><div style="padding:28px"><p style="font-size:16px;margin:0 0 8px">Your <b>${label}</b> OTP is</p><div style="font-size:44px;font-weight:800;letter-spacing:10px;text-align:center;background:#eef6ff;border:2px dashed #0b3b8f;border-radius:14px;padding:18px 8px;margin:16px 0;color:#0b3b8f">${otp}</div><p style="font-size:14px;margin:0">Tap and hold the OTP above to copy it. Valid till <b>${expiry} IST</b>.</p><p style="font-size:13px;color:#5b6b82;margin:16px 0 0">Do not share this OTP with anyone. Smart Bank will never call or message you asking for it.</p></div><div style="padding:14px 28px;background:#f6f9fd;font-size:12px;color:#5b6b82">This is an automatic email from Smart Bank. Please do not reply.</div></div></div>`
    });
    return { delivery: 'email' };
  }
  if (config.isProduction) {
    const error = new Error('Email OTP is not configured. Set SMTP_USER and SMTP_PASS.');
    error.status = 503;
    throw error;
  }
  const otpFile = await otpFiles.save({ purpose, requestId, otpHash, otp, expiresAt });
  return { delivery: 'file', otpFile };
}
module.exports = {
  deliverOtp,
  isConfigured,
  discard: (...args) => otpFiles.discard(...args),
  get directory() { return otpFiles.directory; }
};
