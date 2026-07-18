const mongoose = require("mongoose");
const Company = require("../models/Company");
const SubscriptionPlan = require("../models/SubscriptionPlan");
const Subscription = require("../models/Subscription");

const syncCompanyPlanFeatures = async (companyId, planSlug, extraFields = {}) => {
  const plan = await SubscriptionPlan.findOne({ slug: planSlug }).lean();
  const planFeatures = plan?.features || {};
  const planLimits = plan?.limits || { users: 0, jobs: 0, candidates: 0 };
  await Company.findByIdAndUpdate(companyId, {
    planSlug,
    planFeatures,
    planLimits,
    ...extraFields
  });
};

const upsertPrimarySubscription = async ({
  companyId,
  planSlug,
  provider,
  status,
  externalCustomerId,
  externalSubscriptionId,
  currentPeriodStart,
  currentPeriodEnd
}) => {
  const oid = typeof companyId === "string" ? new mongoose.Types.ObjectId(companyId) : companyId;
  const existing = await Subscription.findOne({ companyId: oid }).sort({ updatedAt: -1 });
  const payload = {
    companyId: oid,
    planSlug,
    provider,
    status,
    externalCustomerId: externalCustomerId || "",
    externalSubscriptionId: externalSubscriptionId || "",
    currentPeriodStart: currentPeriodStart || new Date(),
    currentPeriodEnd: currentPeriodEnd || null
  };
  if (existing) {
    Object.assign(existing, payload);
    await existing.save();
    return existing;
  }
  return Subscription.create(payload);
};

module.exports = { syncCompanyPlanFeatures, upsertPrimarySubscription };
