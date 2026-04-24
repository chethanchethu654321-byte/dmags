const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const Company = require("../models/Company");
const User = require("../models/User");
const Subscription = require("../models/Subscription");
const SubscriptionPlan = require("../models/SubscriptionPlan");
const { ensureUniqueCompanySlug } = require("../services/slug");
const { seedSubscriptionPlans } = require("../services/seedPlans");
const { recordAudit } = require("../services/auditService");
const { sendMail, isConfigured } = require("../services/emailService");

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

const signToken = (user) =>
  jwt.sign(
    {
      userId: user._id,
      role: user.role,
      companyId: user.companyId
    },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || "4h" }
  );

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
    if (!email || !password) {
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
    const valid = await bcrypt.compare(password, user.password);
    if (!valid) return res.status(401).json({ message: "Invalid credentials" });

    const company = await Company.findById(user.companyId).select("slug name onboardingCompletedAt").lean();

    const token = signToken(user);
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
        companyId: user.companyId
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

module.exports = {
  registerCompanyAdmin,
  login
};
