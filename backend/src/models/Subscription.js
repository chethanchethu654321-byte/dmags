const mongoose = require("mongoose");

const subscriptionSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true, index: true },
    planSlug: { type: String, required: true },
    provider: { type: String, enum: ["none", "stripe", "razorpay", "trial"], default: "trial" },
    status: {
      type: String,
      enum: ["trialing", "active", "past_due", "canceled", "incomplete", "paused"],
      default: "trialing"
    },
    externalCustomerId: { type: String, default: "" },
    externalSubscriptionId: { type: String, default: "" },
    currentPeriodStart: { type: Date },
    currentPeriodEnd: { type: Date },
    cancelAtPeriodEnd: { type: Boolean, default: false }
  },
  { timestamps: true }
);

subscriptionSchema.index({ companyId: 1, status: 1 });

module.exports = mongoose.model("Subscription", subscriptionSchema);
