const crypto = require("crypto");
const jwt = require("jsonwebtoken");

const timingSafeEqualStrings = (a, b) => {
  try {
    const ab = Buffer.from(String(a), "utf8");
    const bb = Buffer.from(String(b), "utf8");
    if (ab.length !== bb.length) return false;
    return crypto.timingSafeEqual(ab, bb);
  } catch {
    return false;
  }
};

const platformTokenTtl = () => `${Number(process.env.PLATFORM_TOKEN_TTL_MIN) || 30}m`;

/** Issues a short-lived platform-operator token after a successful key login. */
const signPlatformToken = () =>
  jwt.sign({ scope: "platform-admin" }, process.env.JWT_SECRET, { expiresIn: platformTokenTtl() });

const verifyPlatformToken = (token) => {
  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ["HS256"] });
    return decoded && decoded.scope === "platform-admin";
  } catch {
    return false;
  }
};

/**
 * Guards internal platform-operator routes (cross-tenant). Accepts either a
 * short-lived platform token (Authorization: Bearer, the browser path — the
 * master key is never stored client-side, TOS-024) or the raw key header
 * (server-to-server / ops tooling). PLATFORM_ADMIN_KEY must be configured.
 */
const platformAdmin = (req, res, next) => {
  const configured = (process.env.PLATFORM_ADMIN_KEY || "").trim();
  if (!configured || configured.length < 24) {
    return res.status(503).json({
      message: "Platform admin is disabled. Set PLATFORM_ADMIN_KEY (min 24 chars) on the server to enable it."
    });
  }

  const authHeader = req.headers.authorization || "";
  const bearer = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : null;
  if (bearer && verifyPlatformToken(bearer)) {
    return next();
  }

  const provided = String(req.get("x-platform-admin-key") || "").trim();
  if (timingSafeEqualStrings(provided, configured)) {
    return next();
  }

  return res.status(403).json({ message: "Invalid or expired platform credentials" });
};

/** Login handler: exchanges the master key (sent once) for a short-lived token. */
const platformLogin = (req, res) => {
  const configured = (process.env.PLATFORM_ADMIN_KEY || "").trim();
  if (!configured || configured.length < 24) {
    return res.status(503).json({ message: "Platform admin is disabled on this server." });
  }
  const provided = String((req.body && req.body.key) || req.get("x-platform-admin-key") || "").trim();
  if (!timingSafeEqualStrings(provided, configured)) {
    return res.status(403).json({ message: "Invalid platform admin key" });
  }
  return res.json({ token: signPlatformToken(), expiresInMin: Number(process.env.PLATFORM_TOKEN_TTL_MIN) || 30 });
};

module.exports = platformAdmin;
module.exports.platformLogin = platformLogin;
module.exports.signPlatformToken = signPlatformToken;
