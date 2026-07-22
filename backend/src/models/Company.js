const mongoose = require("mongoose");

const planFeaturesSchema = {
  ai: { type: Boolean, default: true },
  analytics: { type: Boolean, default: true },
  payrollAdvanced: { type: Boolean, default: true },
  performance: { type: Boolean, default: true },
  integrationsMessaging: { type: Boolean, default: true }
};

const companySchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    slug: { type: String, trim: true, lowercase: true, unique: true, sparse: true },
    domain: { type: String, trim: true, lowercase: true },
    isActive: { type: Boolean, default: true },
    billingEmail: { type: String, trim: true, lowercase: true, default: "" },
    onboardingCompletedAt: { type: Date },
    subscriptionStatus: {
      type: String,
      enum: ["trialing", "active", "past_due", "canceled", "incomplete"],
      default: "trialing"
    },
    planSlug: { type: String, default: "trial", lowercase: true, trim: true },
    planFeatures: planFeaturesSchema,
    /** Numeric ceilings synced from the plan; 0 = unlimited. */
    planLimits: {
      users: { type: Number, default: 0, min: 0 },
      jobs: { type: Number, default: 0, min: 0 },
      candidates: { type: Number, default: 0, min: 0 }
    },
    /**
     * Atomic usage counters for plan-limit enforcement (TOS-003). Lazily
     * initialized from real counts; the billing UI still reads live counts.
     */
    usage: {
      users: { type: Number, min: 0 },
      jobs: { type: Number, min: 0 },
      candidates: { type: Number, min: 0 }
    },
    trialEndsAt: { type: Date },
    /** Brief extension while payment webhooks propagate (set when checkout starts). */
    paymentGraceUntil: { type: Date },
    paymentProvider: { type: String, enum: ["none", "stripe", "razorpay"], default: "none" },
    stripeCustomerId: { type: String, default: "" },
    stripeSubscriptionId: { type: String, default: "" },
    razorpayCustomerId: { type: String, default: "" },
    razorpaySubscriptionId: { type: String, default: "" },
    notificationSettings: {
      emailDigest: { type: Boolean, default: true },
      whatsappAlerts: { type: Boolean, default: false }
    },
    whatsappBusinessNumber: { type: String, default: "" }
  },
  { timestamps: true }
);

module.exports = mongoose.model("Company", companySchema);
