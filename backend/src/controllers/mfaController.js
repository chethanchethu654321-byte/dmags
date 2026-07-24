const jwt = require("jsonwebtoken");
const User = require("../models/User");
const Company = require("../models/Company");
const { newSecret, otpauthUri, verifyToken, generateBackupCodes, hashBackupCode } = require("../services/totp");
const { signAccessToken, issueRefreshToken } = require("../services/authSessions");
const { recordAudit } = require("../services/auditService");

const MFA_CHALLENGE_TTL = "5m";

const signChallenge = (user) =>
  jwt.sign({ userId: String(user._id), companyId: String(user.companyId), scope: "mfa-challenge" }, process.env.JWT_SECRET, {
    expiresIn: MFA_CHALLENGE_TTL
  });

/** Issues the real session (access token in body, refresh cookie) after auth. */
const issueSession = async (userId, req, res, extra = {}) => {
  const user = await User.findById(userId).select("-password -mfaSecret -mfaPendingSecret -mfaBackupCodes").lean();
  const token = signAccessToken(user);
  await issueRefreshToken({ user, req, res });
  const company = await Company.findById(user.companyId).select("name slug onboardingCompletedAt").lean();
  return res.json({
    token,
    user: {
      id: user._id,
      name: user.name,
      email: user.email,
      role: user.role,
      companyId: user.companyId,
      emailVerified: Boolean(user.emailVerifiedAt),
      mfaEnabled: Boolean(user.mfaEnabled)
    },
    company: company
      ? { id: company._id, name: company.name, slug: company.slug, onboardingCompletedAt: company.onboardingCompletedAt || null }
      : null,
    ...extra
  });
};

/** Begins enrollment: stores a pending secret and returns the provisioning URI. */
const setupMfa = async (req, res) => {
  const user = await User.findById(req.user.userId).select("email mfaEnabled");
  if (!user) return res.status(404).json({ message: "User not found" });
  if (user.mfaEnabled) return res.status(409).json({ message: "MFA is already enabled" });

  const secret = newSecret();
  user.mfaPendingSecret = secret;
  await user.save();
  return res.json({
    secret,
    otpauthUri: otpauthUri({ secret, accountLabel: user.email, issuer: "TalentOS" }),
    note: "Scan the QR/enter the secret in an authenticator app, then confirm a code to enable MFA."
  });
};

/** Confirms a code against the pending secret, enables MFA, returns backup codes once. */
const enableMfa = async (req, res) => {
  const { code } = req.body || {};
  const user = await User.findById(req.user.userId).select("mfaEnabled mfaPendingSecret");
  if (!user) return res.status(404).json({ message: "User not found" });
  if (user.mfaEnabled) return res.status(409).json({ message: "MFA is already enabled" });
  if (!user.mfaPendingSecret) return res.status(400).json({ message: "Start MFA setup first" });
  if (!verifyToken({ token: code, secret: user.mfaPendingSecret })) {
    return res.status(400).json({ message: "Invalid code. Try again." });
  }

  const { plain, hashes } = generateBackupCodes(10);
  user.mfaSecret = user.mfaPendingSecret;
  user.mfaPendingSecret = null;
  user.mfaEnabled = true;
  user.mfaBackupCodes = hashes;
  await user.save();

  await recordAudit({
    companyId: req.user.companyId,
    actorUserId: req.user.userId,
    action: "security.mfa_enabled",
    resourceType: "User",
    resourceId: req.user.userId,
    metadata: {},
    req
  });
  return res.json({ enabled: true, backupCodes: plain, note: "Store these backup codes securely; each works once." });
};

const disableMfa = async (req, res) => {
  const { code } = req.body || {};
  const user = await User.findById(req.user.userId).select("mfaEnabled mfaSecret mfaBackupCodes");
  if (!user || !user.mfaEnabled) return res.status(400).json({ message: "MFA is not enabled" });
  const ok = verifyToken({ token: code, secret: user.mfaSecret }) || consumeBackupCode(user, code);
  if (!ok) return res.status(400).json({ message: "Invalid code" });

  user.mfaEnabled = false;
  user.mfaSecret = null;
  user.mfaPendingSecret = null;
  user.mfaBackupCodes = [];
  await user.save();
  await recordAudit({
    companyId: req.user.companyId,
    actorUserId: req.user.userId,
    action: "security.mfa_disabled",
    resourceType: "User",
    resourceId: req.user.userId,
    metadata: {},
    req
  });
  return res.json({ enabled: false });
};

const consumeBackupCode = (user, code) => {
  if (!code) return false;
  const h = hashBackupCode(code);
  const idx = user.mfaBackupCodes.indexOf(h);
  if (idx === -1) return false;
  user.mfaBackupCodes.splice(idx, 1); // single use
  return true;
};

/** Second factor at login: verify the challenge token + a TOTP or backup code. */
const verifyMfaChallenge = async (req, res) => {
  const { challenge, code } = req.body || {};
  if (!challenge || !code) return res.status(400).json({ message: "challenge and code are required" });
  let decoded;
  try {
    decoded = jwt.verify(challenge, process.env.JWT_SECRET, { algorithms: ["HS256"] });
  } catch {
    return res.status(401).json({ message: "MFA challenge expired. Sign in again." });
  }
  if (decoded.scope !== "mfa-challenge") return res.status(401).json({ message: "Invalid challenge" });

  const user = await User.findById(decoded.userId).select("mfaEnabled mfaSecret mfaBackupCodes disabledAt companyId");
  if (!user || !user.mfaEnabled) return res.status(400).json({ message: "MFA is not enabled for this account" });
  if (user.disabledAt) return res.status(403).json({ message: "This account has been deactivated." });

  const viaTotp = verifyToken({ token: code, secret: user.mfaSecret });
  const viaBackup = !viaTotp && consumeBackupCode(user, code);
  if (!viaTotp && !viaBackup) return res.status(400).json({ message: "Invalid code" });
  if (viaBackup) await user.save();

  await recordAudit({
    companyId: user.companyId,
    actorUserId: user._id,
    action: "auth.mfa_login",
    resourceType: "User",
    resourceId: user._id,
    metadata: { method: viaBackup ? "backup_code" : "totp" },
    req
  });
  return issueSession(user._id, req, res);
};

module.exports = { setupMfa, enableMfa, disableMfa, verifyMfaChallenge, signChallenge };
