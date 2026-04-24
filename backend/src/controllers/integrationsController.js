const Company = require("../models/Company");
const { sendMail, isConfigured } = require("../services/emailService");
const { sendWhatsApp, isConfigured: isWhatsAppConfigured } = require("../services/whatsappService");
const { recordAudit } = require("../services/auditService");

const getIntegrationSettings = async (req, res) => {
  const company = await Company.findById(req.user.companyId)
    .select("notificationSettings whatsappBusinessNumber billingEmail planFeatures")
    .lean();
  return res.json({
    ...company,
    emailConfigured: isConfigured(),
    whatsappConfigured: isWhatsAppConfigured()
  });
};

const patchIntegrationSettings = async (req, res) => {
  const { notificationSettings, whatsappBusinessNumber } = req.body;
  const $set = {};
  if (notificationSettings && typeof notificationSettings === "object") {
    if (typeof notificationSettings.emailDigest === "boolean") {
      $set["notificationSettings.emailDigest"] = notificationSettings.emailDigest;
    }
    if (typeof notificationSettings.whatsappAlerts === "boolean") {
      $set["notificationSettings.whatsappAlerts"] = notificationSettings.whatsappAlerts;
    }
  }
  if (typeof whatsappBusinessNumber === "string") {
    $set.whatsappBusinessNumber = whatsappBusinessNumber.trim();
  }
  if (!Object.keys($set).length) {
    return res.status(400).json({ message: "No valid fields" });
  }
  const company = await Company.findByIdAndUpdate(req.user.companyId, { $set }, { new: true })
    .select("notificationSettings whatsappBusinessNumber")
    .lean();
  await recordAudit({
    companyId: req.user.companyId,
    actorUserId: req.user.userId,
    action: "integrations.settings_update",
    resourceType: "Company",
    resourceId: req.user.companyId,
    metadata: {},
    req
  });
  return res.json(company);
};

const sendTestEmail = async (req, res) => {
  const { to } = req.body;
  const target = to || req.userDetail?.email;
  if (!target) return res.status(400).json({ message: "Recipient email required" });
  await sendMail({
    to: target,
    subject: "TalentOS email delivery test",
    text: "This message confirms your SMTP integration is working.",
    html: "<p>This message confirms your <strong>SMTP</strong> integration is working.</p>"
  });
  await recordAudit({
    companyId: req.user.companyId,
    actorUserId: req.user.userId,
    action: "integrations.email_test",
    resourceType: "Integration",
    resourceId: "",
    metadata: { to: target },
    req
  });
  return res.json({ ok: true });
};

const sendTestWhatsApp = async (req, res) => {
  const { toE164, message } = req.body;
  if (!toE164) {
    return res.status(400).json({ message: "toE164 is required (E.164, e.g. +15551234567)" });
  }
  await sendWhatsApp({
    toE164,
    body: message || "TalentOS WhatsApp test — your Twilio WhatsApp integration is working."
  });
  await recordAudit({
    companyId: req.user.companyId,
    actorUserId: req.user.userId,
    action: "integrations.whatsapp_test",
    resourceType: "Integration",
    resourceId: "",
    metadata: { toE164 },
    req
  });
  return res.json({ ok: true });
};

module.exports = {
  getIntegrationSettings,
  patchIntegrationSettings,
  sendTestEmail,
  sendTestWhatsApp
};
