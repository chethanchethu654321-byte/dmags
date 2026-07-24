const jwt = require("jsonwebtoken");
const User = require("../models/User");
const Company = require("../models/Company");
const { evaluateSubscriptionBlock } = require("./subscriptionGate");

const auth = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization || "";
    const token = authHeader.startsWith("Bearer ") ? authHeader.split(" ")[1] : null;

    if (!token) {
      return res.status(401).json({ message: "Unauthorized" });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ["HS256"] });

    // Only full session tokens may authorize application routes. Tokens minted for
    // other purposes — the MFA step-up challenge (scope "mfa-challenge") and the
    // platform-operator token (scope "platform-admin") — also carry a userId/sig
    // but must NOT be accepted here, or an attacker with just the password could
    // replay the challenge and skip the second factor (SEC-P4-001). Legacy tokens
    // predating the scope tag have no scope and remain valid until they expire.
    if (decoded.scope && decoded.scope !== "access") {
      return res.status(401).json({ message: "Invalid token" });
    }

    const user = await User.findById(decoded.userId).select("-password").lean();

    if (!user) {
      return res.status(401).json({ message: "User not found" });
    }
    if (user.disabledAt) {
      return res.status(401).json({ message: "This account has been deactivated." });
    }
    const emailVerified = Boolean(user.emailVerifiedAt);

    if (decoded.companyId && String(user.companyId) !== String(decoded.companyId)) {
      return res.status(401).json({ message: "Token tenant mismatch" });
    }

    const company = await Company.findById(user.companyId)
      .select(
        "name slug isActive planSlug planFeatures planLimits subscriptionStatus trialEndsAt paymentGraceUntil stripeSubscriptionId razorpaySubscriptionId stripeCustomerId razorpayCustomerId onboardingCompletedAt billingEmail notificationSettings whatsappBusinessNumber paymentProvider"
      )
      .lean();

    if (!company || !company.isActive) {
      return res.status(403).json({ message: "Company workspace is suspended" });
    }

    req.user = {
      userId: user._id.toString(),
      role: user.role,
      companyId: user.companyId.toString(),
      emailVerified
    };
    req.userDetail = { name: user.name, email: user.email };
    req.tenantCompany = company;

    const path = (req.originalUrl || req.url || "").split("?")[0];
    const block = evaluateSubscriptionBlock(company, req.method, path);
    if (block) {
      return res.status(block.status).json(block.payload);
    }

    return next();
  } catch (error) {
    return res.status(401).json({ message: "Invalid token" });
  }
};

const requireRoles = (...roles) => (req, res, next) => {
  if (!roles.includes(req.user.role)) {
    return res.status(403).json({ message: "Forbidden" });
  }
  return next();
};

module.exports = {
  auth,
  requireRoles
};
