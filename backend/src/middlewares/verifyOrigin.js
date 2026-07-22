/**
 * CSRF hardening (TOS-002). The refresh-token cookie is SameSite=None in
 * production (frontend and API are on different domains), so state-changing
 * requests must be proven same-origin by an allowlisted Origin/Referer.
 *
 * Applies to all mutating methods. GETs are exempt (no state change). Requests
 * with no cookie AND a Bearer token are exempt from the Origin requirement
 * because a stolen cookie is the CSRF threat — pure Bearer calls (mobile,
 * server-to-server, tests) cannot be ridden via the browser's ambient cookie.
 */
const MUTATING = new Set(["POST", "PUT", "PATCH", "DELETE"]);

const allowedOrigins = () =>
  (process.env.CORS_ORIGINS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

const originAllowed = (value, allow) => {
  if (!value) return false;
  try {
    const origin = new URL(value).origin;
    return allow.includes(origin);
  } catch {
    return false;
  }
};

const REFRESH_COOKIE = "talentos_rt";

const verifyOrigin = (req, res, next) => {
  if (!MUTATING.has(req.method)) return next();

  // In dev/test with no allowlist configured, don't block (CORS is open there).
  const allow = allowedOrigins();
  if (allow.length === 0) return next();

  // Only cookie-bearing requests are CSRF-exploitable; a request that carries
  // no refresh cookie can't be ridden via ambient credentials.
  const hasRefreshCookie = Boolean(req.cookies && req.cookies[REFRESH_COOKIE]);
  if (!hasRefreshCookie) return next();

  const origin = req.get("origin");
  const referer = req.get("referer");
  if (originAllowed(origin, allow) || originAllowed(referer, allow)) {
    return next();
  }

  return res.status(403).json({ message: "Cross-origin request blocked" });
};

module.exports = verifyOrigin;
