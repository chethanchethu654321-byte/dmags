const Company = require("../models/Company");
const User = require("../models/User");
const Job = require("../models/Job");
const Candidate = require("../models/Candidate");
const Employee = require("../models/Employee");
const Subscription = require("../models/Subscription");
const { recordAudit } = require("../services/auditService");

/**
 * Cross-tenant list for the platform operator: search, paginate, and see
 * subscription state plus headline usage counts per workspace.
 */
const listTenants = async (req, res) => {
  const page = Math.max(Number(req.query.page) || 1, 1);
  const limit = Math.min(Math.max(Number(req.query.limit) || 25, 1), 100);
  const skip = (page - 1) * limit;

  const filter = {};
  const q = String(req.query.q || "").trim();
  if (q) {
    filter.$or = [
      { name: { $regex: q, $options: "i" } },
      { slug: { $regex: q, $options: "i" } },
      { billingEmail: { $regex: q, $options: "i" } }
    ];
  }
  if (req.query.status) {
    filter.subscriptionStatus = String(req.query.status);
  }

  const [total, companies] = await Promise.all([
    Company.countDocuments(filter),
    Company.find(filter)
      .select("name slug isActive planSlug subscriptionStatus trialEndsAt billingEmail paymentProvider createdAt")
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean()
  ]);

  const ids = companies.map((c) => c._id);
  const countBy = async (Model) => {
    const rows = await Model.aggregate([
      { $match: { companyId: { $in: ids } } },
      { $group: { _id: "$companyId", n: { $sum: 1 } } }
    ]);
    return new Map(rows.map((r) => [String(r._id), r.n]));
  };
  const [users, jobs, candidates, employees] = await Promise.all([
    countBy(User),
    countBy(Job),
    countBy(Candidate),
    countBy(Employee)
  ]);

  return res.json({
    page,
    limit,
    total,
    data: companies.map((c) => ({
      ...c,
      usage: {
        users: users.get(String(c._id)) || 0,
        jobs: jobs.get(String(c._id)) || 0,
        candidates: candidates.get(String(c._id)) || 0,
        employees: employees.get(String(c._id)) || 0
      }
    }))
  });
};

const getTenant = async (req, res) => {
  const company = await Company.findById(req.params.id).lean();
  if (!company) return res.status(404).json({ message: "Tenant not found" });
  const subscription = await Subscription.findOne({ companyId: company._id }).sort({ updatedAt: -1 }).lean();
  return res.json({ company, subscription });
};

/** Suspends or reactivates a workspace (isActive gate checked on every request). */
const setTenantActive = async (req, res) => {
  const { isActive } = req.body || {};
  if (typeof isActive !== "boolean") {
    return res.status(400).json({ message: "isActive boolean is required" });
  }
  const company = await Company.findByIdAndUpdate(req.params.id, { $set: { isActive } }, { new: true })
    .select("name slug isActive")
    .lean();
  if (!company) return res.status(404).json({ message: "Tenant not found" });
  await recordAudit({
    companyId: company._id,
    actorUserId: null,
    action: isActive ? "platform.tenant_reactivated" : "platform.tenant_suspended",
    resourceType: "Company",
    resourceId: company._id,
    metadata: { operator: "platform-admin" },
    req
  });
  return res.json(company);
};

/** Extends (or sets) the trial end date, e.g. for design partners. */
const extendTrial = async (req, res) => {
  const days = Number(req.body ? req.body.days : NaN);
  if (!Number.isFinite(days) || days < 1 || days > 365) {
    return res.status(400).json({ message: "days must be between 1 and 365" });
  }
  const company = await Company.findById(req.params.id);
  if (!company) return res.status(404).json({ message: "Tenant not found" });

  const base =
    company.trialEndsAt && company.trialEndsAt.getTime() > Date.now() ? new Date(company.trialEndsAt) : new Date();
  base.setDate(base.getDate() + days);
  company.trialEndsAt = base;
  if (company.subscriptionStatus === "canceled" || company.subscriptionStatus === "past_due") {
    // A trial extension is an operator override; put the workspace back into trialing.
    company.subscriptionStatus = "trialing";
  }
  await company.save();

  await recordAudit({
    companyId: company._id,
    actorUserId: null,
    action: "platform.trial_extended",
    resourceType: "Company",
    resourceId: company._id,
    metadata: { operator: "platform-admin", days, trialEndsAt: company.trialEndsAt },
    req
  });
  return res.json({ id: company._id, trialEndsAt: company.trialEndsAt, subscriptionStatus: company.subscriptionStatus });
};

module.exports = { listTenants, getTenant, setTenantActive, extendTrial };
