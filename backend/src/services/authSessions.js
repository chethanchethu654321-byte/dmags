const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const RefreshToken = require("../models/RefreshToken");

const REFRESH_COOKIE_NAME = "talentos_rt";

const sha256 = (value) => crypto.createHash("sha256").update(String(value), "utf8").digest("hex");

const refreshTtlMs = () => {
  const days = Number(process.env.REFRESH_TOKEN_TTL_DAYS) || 30;
  return days * 24 * 60 * 60 * 1000;
};

// `scope: "access"` positively marks a full session token. Other JWTs the system
// mints (mfa-challenge, platform-admin) carry a different scope, and the auth
// middleware refuses anything whose scope isn't "access" — so a challenge token
// (issued on the password factor alone) can never be replayed as a session
// (SEC-P4-001).
const signAccessToken = (user) =>
  jwt.sign(
    {
      userId: user._id,
      role: user.role,
      companyId: user.companyId,
      scope: "access"
    },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || "30m", algorithm: "HS256" }
  );

const cookieOptions = () => {
  const isProd = process.env.NODE_ENV === "production";
  return {
    httpOnly: true,
    secure: isProd,
    // Frontend and API run on different domains in production (Vercel + Render),
    // so the cookie must be SameSite=None there. Lax is enough for localhost.
    sameSite: isProd ? "none" : "lax",
    path: "/api/auth",
    maxAge: refreshTtlMs()
  };
};

/**
 * Creates a refresh token record and sets it as an httpOnly cookie on the response.
 * Returns the raw token (only needed by tests / non-browser clients).
 */
const issueRefreshToken = async ({ user, req, res }) => {
  const raw = crypto.randomBytes(48).toString("hex");
  await RefreshToken.create({
    companyId: user.companyId,
    userId: user._id,
    tokenHash: sha256(raw),
    expiresAt: new Date(Date.now() + refreshTtlMs()),
    userAgent: String(req.get("user-agent") || "").slice(0, 300),
    ip: req.ip || ""
  });
  res.cookie(REFRESH_COOKIE_NAME, raw, cookieOptions());
  return raw;
};

/**
 * Validates the presented refresh token and rotates it: the old record is revoked
 * and linked to its replacement. Returns { record } or null when invalid.
 * Reuse of an already-rotated token revokes the whole chain for that user
 * (classic token-theft detection).
 */
const rotateRefreshToken = async ({ rawToken, req, res }) => {
  if (!rawToken) return null;
  const tokenHash = sha256(rawToken);
  const record = await RefreshToken.findOne({ tokenHash });
  if (!record) return null;

  if (record.revokedAt || record.expiresAt.getTime() < Date.now()) {
    if (record.revokedAt && record.replacedByTokenHash) {
      // Token reuse after rotation: assume theft, kill every active session.
      await RefreshToken.updateMany(
        { userId: record.userId, revokedAt: null },
        { $set: { revokedAt: new Date() } }
      );
    }
    return null;
  }

  const raw = crypto.randomBytes(48).toString("hex");
  const replacement = await RefreshToken.create({
    companyId: record.companyId,
    userId: record.userId,
    tokenHash: sha256(raw),
    expiresAt: new Date(Date.now() + refreshTtlMs()),
    userAgent: String(req.get("user-agent") || "").slice(0, 300),
    ip: req.ip || ""
  });
  record.revokedAt = new Date();
  record.replacedByTokenHash = replacement.tokenHash;
  await record.save();
  res.cookie(REFRESH_COOKIE_NAME, raw, cookieOptions());
  return { record: replacement };
};

const revokeRefreshToken = async (rawToken) => {
  if (!rawToken) return;
  await RefreshToken.updateOne(
    { tokenHash: sha256(rawToken), revokedAt: null },
    { $set: { revokedAt: new Date() } }
  );
};

const revokeAllUserSessions = async (userId) => {
  await RefreshToken.updateMany({ userId, revokedAt: null }, { $set: { revokedAt: new Date() } });
};

const clearRefreshCookie = (res) => {
  res.clearCookie(REFRESH_COOKIE_NAME, { ...cookieOptions(), maxAge: 0 });
};

module.exports = {
  REFRESH_COOKIE_NAME,
  sha256,
  signAccessToken,
  issueRefreshToken,
  rotateRefreshToken,
  revokeRefreshToken,
  revokeAllUserSessions,
  clearRefreshCookie
};
