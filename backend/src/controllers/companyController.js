const Company = require("../models/Company");
const User = require("../models/User");
const bcrypt = require("bcryptjs");
const { recordAudit } = require("../services/auditService");
const { validatePassword, generatePassword } = require("../utils/passwordPolicy");
const { revokeAllUserSessions } = require("../services/authSessions");

const stripBillingAndProviderFields = (company) => {
  if (!company || typeof company !== "object") return company;
  const out = { ...company };
  delete out.billingEmail;
  delete out.stripeCustomerId;
  delete out.stripeSubscriptionId;
  delete out.razorpayCustomerId;
  delete out.razorpaySubscriptionId;
  return out;
};

const getCompanyProfile = async (req, res) => {
  const company = await Company.findById(req.user.companyId).lean();
  if (!company) {
    return res.status(404).json({ message: "Company not found" });
  }
  if (req.user.role === "Admin") {
    return res.json(company);
  }
  return res.json(stripBillingAndProviderFields(company));
};

const updateCompanyProfile = async (req, res) => {
  const { name, billingEmail, whatsappBusinessNumber, notificationSettings, expectedVersion } = req.body;
  const $set = {};
  if (typeof name === "string" && name.trim()) $set.name = name.trim();
  if (typeof billingEmail === "string" && billingEmail.trim()) $set.billingEmail = billingEmail.toLowerCase().trim();
  if (typeof whatsappBusinessNumber === "string") $set.whatsappBusinessNumber = whatsappBusinessNumber.trim();
  if (notificationSettings && typeof notificationSettings === "object") {
    if (typeof notificationSettings.emailDigest === "boolean") {
      $set["notificationSettings.emailDigest"] = notificationSettings.emailDigest;
    }
    if (typeof notificationSettings.whatsappAlerts === "boolean") {
      $set["notificationSettings.whatsappAlerts"] = notificationSettings.whatsappAlerts;
    }
  }
  if (!Object.keys($set).length) {
    return res.status(400).json({ message: "No valid fields to update" });
  }
  // Optimistic concurrency: only update if the version still matches, and bump it.
  const filter = { _id: req.user.companyId };
  if (expectedVersion !== undefined) filter.__v = expectedVersion;
  const company = await Company.findOneAndUpdate(filter, { $set, $inc: { __v: 1 } }, { new: true }).lean();
  if (!company) {
    return res.status(409).json({
      code: "VERSION_CONFLICT",
      message: "This record was changed by someone else. Reload and try again."
    });
  }
  await recordAudit({
    companyId: req.user.companyId,
    actorUserId: req.user.userId,
    action: "company.profile_update",
    resourceType: "Company",
    resourceId: req.user.companyId,
    metadata: { fields: Object.keys($set) },
    req
  });
  return res.json(company);
};

const completeOnboarding = async (req, res) => {
  const company = await Company.findByIdAndUpdate(
    req.user.companyId,
    { $set: { onboardingCompletedAt: new Date() } },
    { new: true }
  )
    .select("onboardingCompletedAt name slug")
    .lean();
  await recordAudit({
    companyId: req.user.companyId,
    actorUserId: req.user.userId,
    action: "company.onboarding_completed",
    resourceType: "Company",
    resourceId: req.user.companyId,
    metadata: {},
    req
  });
  return res.json(company);
};

const createUserInTenant = async (req, res) => {
  const { name, email, password, role } = req.body;
  if (!name || !email || !password || !role) {
    return res.status(400).json({ message: "Missing fields" });
  }
  const passwordError = validatePassword(password);
  if (passwordError) {
    return res.status(400).json({ message: passwordError });
  }
  const hashed = await bcrypt.hash(password, 10);
  const user = await User.create({
    companyId: req.user.companyId,
    name,
    email: email.toLowerCase().trim(),
    password: hashed,
    role
  });
  await recordAudit({
    companyId: req.user.companyId,
    actorUserId: req.user.userId,
    action: "company.user_invited",
    resourceType: "User",
    resourceId: user._id,
    metadata: { role },
    req
  });
  return res.status(201).json({ id: user._id, name: user.name, role: user.role, email: user.email });
};

/**
 * Lists the login users in the caller's tenant. Users could be created but never
 * shown, which left the GDPR export/erase and password-reset endpoints (all keyed
 * by userId) with no way to pick a target in the UI. Never returns the password.
 */
const listCompanyUsers = async (req, res) => {
  const users = await User.find({ companyId: req.user.companyId })
    .select("_id name email role isActive createdAt")
    .sort({ createdAt: 1 })
    .lean();
  return res.json({ data: users, total: users.length });
};

/**
 * Admin sets or auto-generates a new password for a user in the same tenant.
 * All of the target user's sessions are revoked. When auto-generated, the
 * password is returned once in the response and never stored in plaintext.
 */
const adminResetUserPassword = async (req, res) => {
  const { userId } = req.params;
  const { newPassword } = req.body || {};

  const user = await User.findOne({ _id: userId, companyId: req.user.companyId });
  if (!user) {
    return res.status(404).json({ message: "User not found in this workspace" });
  }

  let finalPassword = typeof newPassword === "string" && newPassword.trim() ? newPassword.trim() : null;
  let generated = false;
  if (finalPassword) {
    const passwordError = validatePassword(finalPassword);
    if (passwordError) {
      return res.status(400).json({ message: passwordError });
    }
  } else {
    finalPassword = generatePassword();
    generated = true;
  }

  user.password = await bcrypt.hash(finalPassword, 10);
  await user.save();
  await revokeAllUserSessions(user._id);

  await recordAudit({
    companyId: req.user.companyId,
    actorUserId: req.user.userId,
    action: "company.user_password_reset",
    resourceType: "User",
    resourceId: user._id,
    metadata: { generated },
    req
  });

  return res.json({
    message: "Password reset. The user has been signed out of all sessions.",
    ...(generated
      ? {
          temporaryPassword: finalPassword,
          note: "Share this password securely; it is not stored in plaintext and cannot be retrieved again."
        }
      : {})
  });
};

module.exports = {
  getCompanyProfile,
  updateCompanyProfile,
  completeOnboarding,
  createUserInTenant,
  listCompanyUsers,
  adminResetUserPassword
};
