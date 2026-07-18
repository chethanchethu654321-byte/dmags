const crypto = require("crypto");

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

/**
 * Guards internal platform-operator routes (cross-tenant). Requires the
 * PLATFORM_ADMIN_KEY env to be set AND presented via x-platform-admin-key.
 * These routes are for the product operator, never for tenant users.
 */
const platformAdmin = (req, res, next) => {
  const configured = (process.env.PLATFORM_ADMIN_KEY || "").trim();
  if (!configured || configured.length < 24) {
    return res.status(503).json({
      message: "Platform admin is disabled. Set PLATFORM_ADMIN_KEY (min 24 chars) on the server to enable it."
    });
  }
  const provided = String(req.get("x-platform-admin-key") || "").trim();
  if (!timingSafeEqualStrings(provided, configured)) {
    return res.status(403).json({ message: "Invalid platform admin key" });
  }
  return next();
};

module.exports = platformAdmin;
