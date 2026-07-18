const SubscriptionPlan = require("../models/SubscriptionPlan");
const Company = require("../models/Company");
const { slugify, ensureUniqueCompanySlug } = require("./slug");

const DEFAULT_PLANS = [
  {
    slug: "trial",
    name: "Trial",
    description: "Full access for evaluation; upgrade before trial ends.",
    priceMonthly: 0,
    currency: "USD",
    sortOrder: 0,
    isPublic: false,
    features: {
      ai: true,
      analytics: true,
      payrollAdvanced: true,
      performance: true,
      integrationsMessaging: true
    },
    limits: { users: 25, jobs: 10, candidates: 500 },
    stripePriceId: process.env.STRIPE_PRICE_TRIAL || "",
    stripeProductId: process.env.STRIPE_PRODUCT_TRIAL || "",
    razorpayPlanId: process.env.RAZORPAY_PLAN_TRIAL || ""
  },
  {
    slug: "starter",
    name: "Starter",
    description: "Core HR and recruiting without AI and advanced payroll.",
    priceMonthly: 49,
    currency: "USD",
    sortOrder: 10,
    features: {
      ai: false,
      analytics: true,
      payrollAdvanced: false,
      performance: true,
      integrationsMessaging: false
    },
    limits: { users: 15, jobs: 10, candidates: 1000 },
    stripePriceId: process.env.STRIPE_PRICE_STARTER || "",
    stripeProductId: process.env.STRIPE_PRODUCT_STARTER || "",
    razorpayPlanId: process.env.RAZORPAY_PLAN_STARTER || ""
  },
  {
    slug: "growth",
    name: "Growth",
    description: "AI-assisted hiring, analytics, and advanced payroll.",
    priceMonthly: 149,
    currency: "USD",
    sortOrder: 20,
    features: {
      ai: true,
      analytics: true,
      payrollAdvanced: true,
      performance: true,
      integrationsMessaging: true
    },
    limits: { users: 100, jobs: 50, candidates: 10000 },
    stripePriceId: process.env.STRIPE_PRICE_GROWTH || "",
    stripeProductId: process.env.STRIPE_PRODUCT_GROWTH || "",
    razorpayPlanId: process.env.RAZORPAY_PLAN_GROWTH || ""
  },
  {
    slug: "enterprise",
    name: "Enterprise",
    description: "Everything in Growth plus priority messaging channels.",
    priceMonthly: 399,
    currency: "USD",
    sortOrder: 30,
    features: {
      ai: true,
      analytics: true,
      payrollAdvanced: true,
      performance: true,
      integrationsMessaging: true
    },
    limits: { users: 1000, jobs: 500, candidates: 100000 },
    stripePriceId: process.env.STRIPE_PRICE_ENTERPRISE || "",
    stripeProductId: process.env.STRIPE_PRODUCT_ENTERPRISE || "",
    razorpayPlanId: process.env.RAZORPAY_PLAN_ENTERPRISE || ""
  },
  {
    slug: "suspended",
    name: "Suspended (read-only)",
    description: "Applied when a subscription is canceled: analytics only, no premium modules.",
    priceMonthly: 0,
    currency: "USD",
    sortOrder: 99,
    isPublic: false,
    features: {
      ai: false,
      analytics: true,
      payrollAdvanced: false,
      performance: false,
      integrationsMessaging: false
    },
    limits: { users: 15, jobs: 10, candidates: 1000 },
    stripePriceId: "",
    stripeProductId: "",
    razorpayPlanId: ""
  }
];

const seedSubscriptionPlans = async () => {
  for (const plan of DEFAULT_PLANS) {
    await SubscriptionPlan.findOneAndUpdate(
      { slug: plan.slug },
      { $set: plan },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
  }
};

const backfillCompanySlugs = async () => {
  const missing = await Company.find({ $or: [{ slug: { $exists: false } }, { slug: null }, { slug: "" }] })
    .select("_id name")
    .lean();
  for (const row of missing) {
    const slug = await ensureUniqueCompanySlug(row.name || "company");
    await Company.updateOne({ _id: row._id }, { $set: { slug } });
  }
};

const ensureTrialDefaults = async () => {
  const trialEnd = () => {
    const d = new Date();
    d.setDate(d.getDate() + 14);
    return d;
  };
  await Company.updateMany(
    {
      $or: [{ trialEndsAt: { $exists: false } }, { trialEndsAt: null }],
      subscriptionStatus: "trialing",
      planSlug: "trial"
    },
    { $set: { trialEndsAt: trialEnd(), planSlug: "trial" } }
  );
  await Company.updateMany(
    { $or: [{ planFeatures: { $exists: false } }, { planFeatures: null }] },
    {
      $set: {
        planFeatures: {
          ai: true,
          analytics: true,
          payrollAdvanced: true,
          performance: true,
          integrationsMessaging: true
        }
      }
    }
  );
  // Backfill numeric plan limits for companies created before limits existed.
  for (const plan of DEFAULT_PLANS) {
    await Company.updateMany(
      { planSlug: plan.slug, $or: [{ planLimits: { $exists: false } }, { planLimits: null }] },
      { $set: { planLimits: plan.limits } }
    );
  }
};

module.exports = {
  seedSubscriptionPlans,
  backfillCompanySlugs,
  ensureTrialDefaults,
  DEFAULT_PLANS,
  slugify
};
