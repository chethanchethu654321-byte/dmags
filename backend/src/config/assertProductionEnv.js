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

  if (errors.length) {
    const message = ["Production configuration error(s):", ...errors.map((e) => `  - ${e}`)].join("\n");
    throw new Error(message);
  }
}

module.exports = { assertProductionEnv };
