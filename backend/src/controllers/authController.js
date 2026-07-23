const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const Company = require("../models/Company");
const User = require("../models/User");
const Subscription = require("../models/Subscription");
const SubscriptionPlan = require("../models/SubscriptionPlan");
const AuthToken = require("../models/AuthToken");
const { ensureUniqueCompanySlug } = require("../services/slug");
const { seedSubscriptionPlans } = require("../services/seedPlans");
const { recordAudit } = require("../services/auditService");
const { sendMail, isConfigured } = require("../services/emailService");
const { validatePassword } = require("../utils/passwordPolicy");
const {
  REFRESH_COOKIE_NAME,
  sha256,
  signAccessToken,
  issueRefreshToken,
  rotateRefreshToken,
  revokeRefreshToken,
  revokeAllUserSessions,
  clearRefreshCookie
} = require("../services/authSessions");

const appPublicUrl = () => (process.env.APP_PUBLIC_URL || "http://localhost:3000").replace(/\/$/, "");

/**
 * Creates a single-use token (raw returned, hash stored) for reset/verify emails.
 */
const createAuthToken = async ({ user, purpose, ttlMinutes }) => {
  const raw = crypto.randomBytes(32).toString("hex");
  await AuthToken.create({
    companyId: user.companyId,
    userId: user._id,
    purpose,
    tokenHash: sha256(raw),
    expiresAt: new Date(Date.now() + ttlMinutes * 60 * 1000)
  });
  return raw;
};

const sendVerificationEmail = async (user, companyName) => {
  if (!isConfigured()) return;
  const raw = await createAuthToken({ user, purpose: "email_verify", ttlMinutes: 7 * 24 * 60 });
  const link = `${appPublicUrl()}/verify-email?token=${raw}`;
  await sendMail({
    to: user.email,
    subject: `Verify your email — ${companyName || "TalentOS"}`,
    text: `Confirm this email address for your TalentOS account.\n\nOpen this link to verify:\n${link}\n\nThe link expires in 7 days. If you did not create this account, ignore this email.`
  }).catch(() => {});
};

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

const signToken = (user) => signAccessToken(user);

const registerCompanyAdmin = async (req, res) => {
  try {
    const isProd = process.env.NODE_ENV === "production";
    const signupSecret = (process.env.COMPANY_SIGNUP_SECRET || "").trim();

    if (isProd && !signupSecret) {
      return res.status(503).json({
        message:
          "Public company registration is disabled until COMPANY_SIGNUP_SECRET is configured on the server."
      });
    }

    if (signupSecret) {
      const provided = String(req.get("x-company-signup-secret") || req.body.signupSecret || "").trim();
      if (!timingSafeEqualStrings(provided, signupSecret)) {
        return res.status(403).json({ message: "Invalid or missing company signup secret" });
      }
    }

    await seedSubscriptionPlans();
    const { companyName, adminName, email, password } = req.body;
    if (!companyName || !adminName || !email || !password) {
      return res.status(400).json({ message: "Missing required fields" });
    }
    const passwordError = validatePassword(password);
    if (passwordError) {
      return res.status(400).json({ message: passwordError });
    }

    const slug = await ensureUniqueCompanySlug(companyName);
    const trialEndsAt = new Date();
    trialEndsAt.setDate(trialEndsAt.getDate() + 14);

    const trialPlan = await SubscriptionPlan.findOne({ slug: "trial" }).lean();
    const planFeatures = trialPlan?.features || {
      ai: true,
      analytics: true,
      payrollAdvanced: true,
      performance: true,
      integrationsMessaging: true
    };

    const company = await Company.create({
      name: companyName.trim(),
      slug,
      billingEmail: email.toLowerCase().trim(),
      subscriptionStatus: "trialing",
      planSlug: "trial",
      planFeatures,
      planLimits: trialPlan?.limits || { users: 25, jobs: 10, candidates: 500 },
      trialEndsAt
    });

    const hashedPassword = await bcrypt.hash(password, 10);

    const user = await User.create({
      companyId: company._id,
      name: adminName,
      email: email.toLowerCase().trim(),
      password: hashedPassword,
      role: "Admin"
    });

    await Subscription.create({
      companyId: company._id,
      planSlug: "trial",
      provider: "trial",
      status: "trialing",
      currentPeriodStart: new Date(),
      currentPeriodEnd: trialEndsAt
    });

    const token = signToken(user);
    await issueRefreshToken({ user, req, res });
    await recordAudit({
      companyId: company._id,
      actorUserId: user._id,
      action: "company.self_signup",
      resourceType: "Company",
      resourceId: company._id,
      metadata: { planSlug: "trial" },
      req
    });

    if (isConfigured()) {
      void sendMail({
        to: email.toLowerCase().trim(),
        subject: `Welcome to TalentOS — ${company.name}`,
        text: `Your workspace "${company.name}" is live.\n\nWorkspace slug: ${slug}\nUse this slug when signing in if your email is registered with more than one company.\n\nTrial ends: ${trialEndsAt.toISOString().slice(0, 10)}.`
      }).catch(() => {});
      void sendVerificationEmail(user, company.name);
    }

    return res.status(201).json({
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        companyId: user.companyId
      },
      company: {
        id: company._id,
        name: company.name,
        slug: company.slug,
        planSlug: company.planSlug,
        trialEndsAt: company.trialEndsAt,
        onboardingCompletedAt: company.onboardingCompletedAt || null
      }
    });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

const login = async (req, res) => {
  try {
    const { email, password, companyId, workspaceSlug } = req.body;
    // Must be strings: a JSON object here (e.g. {"$ne":null}) is truthy and would
    // otherwise reach .toLowerCase() and throw a 500. Rejecting non-strings also
    // stops query-operator payloads reaching Mongo at all (QA-002).
    if (typeof email !== "string" || typeof password !== "string" || !email || !password) {
      return res.status(400).json({ message: "email and password are required" });
    }

    const normalizedEmail = email.toLowerCase().trim();
    let resolvedCompanyId = companyId;

    if (!resolvedCompanyId) {
      if (workspaceSlug) {
        const company = await Company.findOne({ slug: String(workspaceSlug).trim().toLowerCase() })
          .select("_id")
          .lean();
        if (!company) {
          return res.status(400).json({ message: "Workspace not found. Check your workspace URL." });
        }
        resolvedCompanyId = company._id.toString();
      } else {
        const matches = await User.find({ email: normalizedEmail }).select("companyId").lean();
        if (matches.length === 0) {
          return res.status(401).json({ message: "Invalid credentials" });
        }
        if (matches.length > 1) {
          return res.status(400).json({
            message: "This email belongs to multiple workspaces. Enter your workspace slug (subdomain) or company ID."
          });
        }
        resolvedCompanyId = matches[0].companyId.toString();
      }
    }

    const user = await User.findOne({ email: normalizedEmail, companyId: resolvedCompanyId }).lean();

    if (!user) return res.status(401).json({ message: "Invalid credentials" });
    if (user.disabledAt) return res.status(403).json({ message: "This account has been deactivated." });
    const valid = await bcrypt.compare(password, user.password);
    if (!valid) return res.status(401).json({ message: "Invalid credentials" });

    // MFA step-up: when enabled, issue a short-lived challenge instead of a
    // session; the client completes at POST /api/auth/mfa/verify.
    if (user.mfaEnabled) {
      const { signChallenge } = require("./mfaController");
      return res.json({ mfaRequired: true, challenge: signChallenge(user) });
    }

    const company = await Company.findById(user.companyId).select("slug name onboardingCompletedAt").lean();

    const token = signToken(user);
    await issueRefreshToken({ user, req, res });
    await recordAudit({
      companyId: user.companyId,
      actorUserId: user._id,
      action: "auth.login",
      resourceType: "User",
      resourceId: user._id,
      metadata: {},
      req
    });

    return res.json({
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        companyId: user.companyId,
        emailVerified: Boolean(user.emailVerifiedAt)
      },
      company: company
        ? {
            id: company._id,
            name: company.name,
            slug: company.slug,
            onboardingCompletedAt: company.onboardingCompletedAt || null
          }
        : null
    });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

/**
 * Exchanges a valid refresh cookie for a fresh access token, rotating the
 * refresh token in the process. 401 when the cookie is missing/invalid/reused.
 */
const refresh = async (req, res) => {
  const rawToken = req.cookies ? req.cookies[REFRESH_COOKIE_NAME] : null;
  const rotated = await rotateRefreshToken({ rawToken, req, res });
  if (!rotated) {
    clearRefreshCookie(res);
    return res.status(401).json({ message: "Session expired. Sign in again." });
  }

  const user = await User.findById(rotated.record.userId).select("-password").lean();
  if (!user) {
    clearRefreshCookie(res);
    return res.status(401).json({ message: "Session expired. Sign in again." });
  }

  const token = signAccessToken(user);
  return res.json({
    token,
    user: {
      id: user._id,
      name: user.name,
      email: user.email,
      role: user.role,
      companyId: user.companyId,
      emailVerified: Boolean(user.emailVerifiedAt)
    }
  });
};

const logout = async (req, res) => {
  const rawToken = req.cookies ? req.cookies[REFRESH_COOKIE_NAME] : null;
  await revokeRefreshToken(rawToken);
  clearRefreshCookie(res);
  return res.json({ message: "Signed out" });
};

/**
 * Always answers 200 with a generic message so attackers cannot probe which
 * emails exist. Sends one reset email per matching user (an email may exist in
 * several workspaces; optional workspaceSlug narrows it to one).
 */
const forgotPassword = async (req, res) => {
  const genericResponse = {
    message: "If that email is registered, a password reset link has been sent."
  };

  const { email, workspaceSlug } = req.body || {};
  if (!email) {
    return res.status(400).json({ message: "email is required" });
  }
  if (!isConfigured()) {
    // Without SMTP there is no way to deliver the link; be explicit instead of
    // silently pretending an email went out.
    return res.status(503).json({
      message: "Password reset by email is not available. Contact your workspace admin to reset your password."
    });
  }

  const normalizedEmail = String(email).toLowerCase().trim();
  const query = { email: normalizedEmail };
  if (workspaceSlug) {
    const company = await Company.findOne({ slug: String(workspaceSlug).trim().toLowerCase() })
      .select("_id")
      .lean();
    if (!company) return res.json(genericResponse);
    query.companyId = company._id;
  }

  const users = await User.find(query).select("_id companyId email name").lean();
  for (const user of users) {
    const company = await Company.findById(user.companyId).select("name slug").lean();
    const raw = await createAuthToken({ user, purpose: "password_reset", ttlMinutes: 30 });
    const link = `${appPublicUrl()}/reset-password?token=${raw}`;
    await sendMail({
      to: user.email,
      subject: `Reset your TalentOS password${company ? ` — ${company.name}` : ""}`,
      text: `A password reset was requested for your account${company ? ` in workspace "${company.name}" (slug: ${company.slug})` : ""}.\n\nOpen this link to choose a new password (valid for 30 minutes):\n${link}\n\nIf you did not request this, you can ignore this email; your password is unchanged.`
    }).catch(() => {});
    await recordAudit({
      companyId: user.companyId,
      actorUserId: user._id,
      action: "auth.password_reset_requested",
      resourceType: "User",
      resourceId: user._id,
      metadata: {},
      req
    });
  }

  return res.json(genericResponse);
};

const resetPassword = async (req, res) => {
  const { token, password } = req.body || {};
  if (!token || !password) {
    return res.status(400).json({ message: "token and password are required" });
  }
  const passwordError = validatePassword(password);
  if (passwordError) {
    return res.status(400).json({ message: passwordError });
  }

  const record = await AuthToken.findOne({
    tokenHash: sha256(token),
    purpose: "password_reset",
    usedAt: null,
    expiresAt: { $gt: new Date() }
  });
  if (!record) {
    return res.status(400).json({ message: "This reset link is invalid or has expired. Request a new one." });
  }

  const user = await User.findById(record.userId);
  if (!user) {
    return res.status(400).json({ message: "This reset link is invalid or has expired. Request a new one." });
  }

  user.password = await bcrypt.hash(password, 10);
  await user.save();
  record.usedAt = new Date();
  await record.save();

  // Any leaked session dies with the old password.
  await revokeAllUserSessions(user._id);

  await recordAudit({
    companyId: user.companyId,
    actorUserId: user._id,
    action: "auth.password_reset_completed",
    resourceType: "User",
    resourceId: user._id,
    metadata: {},
    req
  });

  return res.json({ message: "Password updated. Sign in with your new password." });
};

const verifyEmail = async (req, res) => {
  const { token } = req.body || {};
  if (!token) {
    return res.status(400).json({ message: "token is required" });
  }

  const record = await AuthToken.findOne({
    tokenHash: sha256(token),
    purpose: "email_verify",
    usedAt: null,
    expiresAt: { $gt: new Date() }
  });
  if (!record) {
    return res.status(400).json({ message: "This verification link is invalid or has expired." });
  }

  const user = await User.findById(record.userId);
  if (!user) {
    return res.status(400).json({ message: "This verification link is invalid or has expired." });
  }

  if (!user.emailVerifiedAt) {
    user.emailVerifiedAt = new Date();
    await user.save();
  }
  record.usedAt = new Date();
  await record.save();

  return res.json({ message: "Email verified. You're all set." });
};

/** Authenticated: re-sends the verification email for the current user. */
const resendVerification = async (req, res) => {
  const user = await User.findById(req.user.userId).select("-password").lean();
  if (!user) return res.status(404).json({ message: "User not found" });
  if (user.emailVerifiedAt) {
    return res.json({ message: "Email is already verified." });
  }
  if (!isConfigured()) {
    return res.status(503).json({ message: "Email sending is not configured on this server." });
  }
  await sendVerificationEmail(user, req.tenantCompany ? req.tenantCompany.name : "");
  return res.json({ message: "Verification email sent." });
};

module.exports = {
  registerCompanyAdmin,
  login,
  refresh,
  logout,
  forgotPassword,
  resetPassword,
  verifyEmail,
  resendVerification
};
