const cors = require("cors");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");

const isTest = process.env.NODE_ENV === "test";

/**
 * When REDIS_URL is set, rate-limit counters live in Redis so limits hold
 * across multiple API instances. Without it, the in-memory store is used —
 * fine for a single instance, not for horizontal scaling.
 */
let redisClient = null;
const getRedisClient = () => {
  const url = (process.env.REDIS_URL || "").trim();
  if (!url) return null;
  if (!redisClient) {
    const Redis = require("ioredis");
    redisClient = new Redis(url, {
      maxRetriesPerRequest: 2,
      enableOfflineQueue: false,
      lazyConnect: false
    });
    redisClient.on("error", (err) => {
      // Rate limiting degrades to failing open on Redis outage; log, don't crash.
      console.error("Redis rate-limit store error:", err.message);
    });
  }
  return redisClient;
};

const buildStore = (prefix) => {
  const client = getRedisClient();
  if (!client) return undefined; // express-rate-limit falls back to memory store
  const { RedisStore } = require("rate-limit-redis");
  return new RedisStore({
    sendCommand: (...args) => client.call(...args),
    prefix
  });
};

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
      allowedHeaders: ["Content-Type", "Authorization", "X-Company-Signup-Secret", "X-Platform-Admin-Key"]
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
      allowedHeaders: ["Content-Type", "Authorization", "X-Company-Signup-Secret", "X-Platform-Admin-Key"]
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
  store: buildStore("rl:auth:"),
  message: { message: "Too many authentication attempts. Try again later." },
  skip: () => isTest && process.env.DISABLE_RATE_LIMIT === "1"
});

const sensitiveOpLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: isTest ? 2000 : Number(process.env.RATE_LIMIT_SENSITIVE_PER_USER) || 30,
  standardHeaders: true,
  legacyHeaders: false,
  store: buildStore("rl:sensitive:"),
  keyGenerator: (req) => (req.user ? `${req.user.companyId}:${req.user.userId}` : req.ip),
  message: { message: "Too many requests for this operation. Try again later." },
  skip: () => isTest && process.env.DISABLE_RATE_LIMIT === "1"
});

// AI endpoints can call OpenAI (real cost) and parse files — throttle per user
// to cap spend and abuse (TOS-021). Keyed per tenant+user.
const aiLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: isTest ? 5000 : Number(process.env.RATE_LIMIT_AI_PER_USER) || 120,
  standardHeaders: true,
  legacyHeaders: false,
  store: buildStore("rl:ai:"),
  keyGenerator: (req) => (req.user ? `${req.user.companyId}:${req.user.userId}` : req.ip),
  message: { message: "AI request limit reached for this hour. Try again later." },
  skip: () => isTest && process.env.DISABLE_RATE_LIMIT === "1"
});

// General guard on all mutating traffic per tenant+user, defending against
// scripted bulk abuse (TOS-021). Generous ceiling so normal use is unaffected.
const writeLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: isTest ? 100000 : Number(process.env.RATE_LIMIT_WRITE_PER_USER) || 600,
  standardHeaders: true,
  legacyHeaders: false,
  store: buildStore("rl:write:"),
  keyGenerator: (req) => (req.user ? `${req.user.companyId}:${req.user.userId}` : req.ip),
  message: { message: "Too many requests. Slow down and try again shortly." },
  skip: (req) => req.method === "GET" || (isTest && process.env.DISABLE_RATE_LIMIT === "1")
});

module.exports = {
  getCorsOptions,
  helmetMiddleware,
  authIpLimiter,
  sensitiveOpLimiter,
  aiLimiter,
  writeLimiter
};
