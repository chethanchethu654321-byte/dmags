const nodemailer = require("nodemailer");

const getTransport = () => {
  const host = process.env.SMTP_HOST;
  const port = process.env.SMTP_PORT ? Number(process.env.SMTP_PORT) : 587;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  if (!host || !user || !pass) return null;
  return nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass }
  });
};

const isConfigured = () => Boolean(getTransport());

const sendMail = async ({ to, subject, text, html }) => {
  const transport = getTransport();
  if (!transport) {
    throw new Error("Email is not configured (set SMTP_HOST, SMTP_USER, SMTP_PASS)");
  }
  const from = process.env.EMAIL_FROM || process.env.SMTP_USER;
  await transport.sendMail({
    from,
    to,
    subject,
    text: text || "",
    html: html || text || ""
  });
};

module.exports = { sendMail, isConfigured, getTransport };
