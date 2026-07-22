const crypto = require("crypto");
const ApiKey = require("../models/ApiKey");
const WebhookEndpoint = require("../models/WebhookEndpoint");
const { recordAudit } = require("../services/auditService");

const sha256 = (v) => crypto.createHash("sha256").update(String(v)).digest("hex");

// ---- API keys ----
const createApiKey = async (req, res) => {
  const { name, scope } = req.body;
  const prefix = `tos_${crypto.randomBytes(4).toString("hex")}`;
  const secret = crypto.randomBytes(24).toString("hex");
  const raw = `${prefix}.${secret}`;
  const doc = await ApiKey.create({
    companyId: req.user.companyId,
    name,
    prefix,
    keyHash: sha256(raw),
    scope: scope || "read",
    createdBy: req.user.userId
  });
  await recordAudit({
    companyId: req.user.companyId,
    actorUserId: req.user.userId,
    action: "integrations.api_key_created",
    resourceType: "ApiKey",
    resourceId: doc._id,
    metadata: { name, scope: doc.scope },
    req
  });
  return res.status(201).json({
    id: doc._id,
    name: doc.name,
    prefix,
    scope: doc.scope,
    apiKey: raw,
    note: "Store this key now — it is not shown again."
  });
};

const listApiKeys = async (req, res) => {
  const keys = await ApiKey.find({ companyId: req.user.companyId })
    .select("name prefix scope lastUsedAt revokedAt createdAt")
    .sort({ createdAt: -1 })
    .lean();
  return res.json({ data: keys });
};

const revokeApiKey = async (req, res) => {
  const key = await ApiKey.findOneAndUpdate(
    { _id: req.params.id, companyId: req.user.companyId, revokedAt: null },
    { $set: { revokedAt: new Date() } },
    { new: true }
  );
  if (!key) return res.status(404).json({ message: "API key not found or already revoked" });
  return res.json({ id: key._id, revoked: true });
};

// ---- Webhooks ----
const createWebhook = async (req, res) => {
  const { url, events, kind } = req.body;
  const secret = crypto.randomBytes(24).toString("hex");
  const doc = await WebhookEndpoint.create({
    companyId: req.user.companyId,
    url,
    secret,
    events: events && events.length ? events : ["*"],
    kind: kind || "generic",
    createdBy: req.user.userId
  });
  return res.status(201).json({
    id: doc._id,
    url: doc.url,
    events: doc.events,
    kind: doc.kind,
    secret,
    note: "Verify deliveries with the X-TalentOS-Signature HMAC-SHA256 header using this secret."
  });
};

const listWebhooks = async (req, res) => {
  const hooks = await WebhookEndpoint.find({ companyId: req.user.companyId })
    .select("url events kind active lastStatus lastDeliveredAt createdAt")
    .sort({ createdAt: -1 })
    .lean();
  return res.json({ data: hooks });
};

const deleteWebhook = async (req, res) => {
  const hook = await WebhookEndpoint.findOneAndDelete({ _id: req.params.id, companyId: req.user.companyId });
  if (!hook) return res.status(404).json({ message: "Webhook not found" });
  return res.json({ id: hook._id, deleted: true });
};

module.exports = { createApiKey, listApiKeys, revokeApiKey, createWebhook, listWebhooks, deleteWebhook, sha256 };
