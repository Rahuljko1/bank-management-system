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
    await mailer.sendMail({
      from: config.mail.from || config.mail.user,
      to,
      subject: `Smart Bank ${label} OTP`,
      text: `Your Smart Bank ${label} OTP is ${otp}. It expires at ${new Date(expiresAt).toISOString()}. Do not share it with anyone.`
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
