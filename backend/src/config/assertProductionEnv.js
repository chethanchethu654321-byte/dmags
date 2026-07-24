/**
 * Fails fast in production when critical env vars are missing.
 * Does nothing when NODE_ENV is not "production".
 */
function assertProductionEnv() {
  if (process.env.NODE_ENV !== "production") {
    return;
  }

  const errors = [];

  const corsOrigins = (process.env.CORS_ORIGINS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (corsOrigins.length === 0) {
    errors.push("CORS_ORIGINS must be set to a non-empty comma-separated allowlist.");
  }

  const jwtSecret = (process.env.JWT_SECRET || "").trim();
  if (!jwtSecret) {
    errors.push("JWT_SECRET must be set to a non-empty value.");
  } else if (jwtSecret.length < 32) {
    // A short HMAC secret is brute-forceable, which would let an attacker forge
    // session tokens. Require a high-entropy value in production (SEC-P4-002).
    errors.push("JWT_SECRET must be at least 32 characters for adequate entropy.");
  }

  if (!(process.env.MONGO_URI || "").trim()) {
    errors.push("MONGO_URI must be set for database connection.");
  }

  // Non-fatal readiness warnings: the app boots without these, but an operator
  // should see at startup that a production capability is degraded (OPS-P7-002).
  const warnings = [];
  if (!(process.env.SMTP_HOST || "").trim()) {
    warnings.push("SMTP_HOST is not set — transactional email (verification, password reset, notifications) will fail.");
  }
  if (!(process.env.REDIS_URL || "").trim()) {
    warnings.push("REDIS_URL is not set — rate-limit counters are per-instance; limits will NOT hold across horizontally-scaled replicas.");
  }
  if (!(process.env.SENTRY_DSN || "").trim()) {
    warnings.push("SENTRY_DSN is not set — no error tracking/alerting.");
  }
  if (Number(process.env.TRUST_PROXY_HOPS || 0) === 0) {
    warnings.push("TRUST_PROXY_HOPS is 0 — behind a proxy/load balancer, req.ip and per-IP rate limiting will be wrong. Set it to the number of trusted proxy hops (Render/Vercel: 1).");
  }
  for (const w of warnings) {
    // eslint-disable-next-line no-console
    console.warn(`[startup warning] ${w}`);
  }

  if (errors.length) {
    const message = ["Production configuration error(s):", ...errors.map((e) => `  - ${e}`)].join("\n");
    throw new Error(message);
  }
}

module.exports = { assertProductionEnv };
