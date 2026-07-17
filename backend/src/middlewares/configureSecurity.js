const cors = require("cors");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");

const isTest = process.env.NODE_ENV === "test";

const getCorsOptions = () => {
  const raw = process.env.CORS_ORIGINS || "";
  const origins = raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (origins.length) {
    return {
      origin: origins,
      credentials: true,
      methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type", "Authorization", "X-Company-Signup-Secret"]
    };
  }
  if (process.env.NODE_ENV === "production") {
    console.error(
      "CORS_ORIGINS is not set. Refusing credentialed cross-origin requests in production. Set CORS_ORIGINS to a comma-separated allowlist."
    );
    return {
      origin: false,
      credentials: true,
      methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type", "Authorization", "X-Company-Signup-Secret"]
    };
  }
  return { origin: true, credentials: true };
};

// Helmet defaults include a restrictive Content-Security-Policy, which is safe
// for a JSON API and hardens any HTML error/status responses.
const helmetMiddleware = helmet({
  crossOriginResourcePolicy: { policy: "cross-origin" }
});

const authIpLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: isTest ? 2000 : Number(process.env.RATE_LIMIT_AUTH_PER_IP) || 80,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: "Too many authentication attempts. Try again later." },
  skip: () => isTest && process.env.DISABLE_RATE_LIMIT === "1"
});

const sensitiveOpLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: isTest ? 2000 : Number(process.env.RATE_LIMIT_SENSITIVE_PER_USER) || 30,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => (req.user ? `${req.user.companyId}:${req.user.userId}` : req.ip),
  message: { message: "Too many requests for this operation. Try again later." },
  skip: () => isTest && process.env.DISABLE_RATE_LIMIT === "1"
});

module.exports = {
  getCorsOptions,
  helmetMiddleware,
  authIpLimiter,
  sensitiveOpLimiter
};
