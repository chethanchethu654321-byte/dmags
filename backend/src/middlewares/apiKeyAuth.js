const ApiKey = require("../models/ApiKey");
const { sha256 } = require("../controllers/integrationsApiController");

/**
 * Authenticates a programmatic request via API key (Authorization: Bearer
 * tos_... or X-API-Key header). Populates req.apiClient = { companyId, scope }.
 */
const apiKeyAuth = async (req, res, next) => {
  const header = req.get("x-api-key") || (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  const raw = String(header || "").trim();
  if (!raw || !raw.startsWith("tos_")) {
    return res.status(401).json({ message: "API key required" });
  }
  const prefix = raw.split(".")[0];
  const key = await ApiKey.findOne({ prefix, keyHash: sha256(raw), revokedAt: null });
  if (!key) return res.status(401).json({ message: "Invalid API key" });

  req.apiClient = { companyId: key.companyId, scope: key.scope, keyId: key._id };
  ApiKey.updateOne({ _id: key._id }, { $set: { lastUsedAt: new Date() } }).catch(() => {});
  return next();
};

module.exports = apiKeyAuth;
