const mongoose = require("mongoose");

const featureSchema = {
  ai: { type: Boolean, default: false },
  analytics: { type: Boolean, default: true },
  payrollAdvanced: { type: Boolean, default: false },
  performance: { type: Boolean, default: true },
  integrationsMessaging: { type: Boolean, default: false }
};

const subscriptionPlanSchema = new mongoose.Schema(
  {
    slug: { type: String, required: true, unique: true, trim: true, lowercase: true },
    name: { type: String, required: true, trim: true },
    description: { type: String, default: "" },
    priceMonthly: { type: Number, required: true, min: 0 },
    currency: { type: String, default: "USD", uppercase: true, maxlength: 3 },
    isPublic: { type: Boolean, default: true },
    features: featureSchema,
    stripePriceId: { type: String, default: "" },
    stripeProductId: { type: String, default: "" },
    razorpayPlanId: { type: String, default: "" },
    sortOrder: { type: Number, default: 0 }
  },
  { timestamps: true }
);

module.exports = mongoose.model("SubscriptionPlan", subscriptionPlanSchema);
