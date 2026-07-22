const mongoose = require("mongoose");

/**
 * A tenant-registered outbound webhook. Deliveries are HMAC-SHA256 signed with
 * `secret` (X-TalentOS-Signature header). `slack` marks Slack/Teams incoming
 * webhooks, which receive a `{ text }` payload instead of the event JSON.
 */
const webhookEndpointSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true, index: true },
    url: { type: String, required: true, trim: true },
    secret: { type: String, required: true },
    events: { type: [String], default: ["*"] }, // "*" = all events
    kind: { type: String, enum: ["generic", "slack"], default: "generic" },
    active: { type: Boolean, default: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    lastStatus: { type: Number, default: null },
    lastDeliveredAt: { type: Date, default: null }
  },
  { timestamps: true }
);

module.exports = mongoose.model("WebhookEndpoint", webhookEndpointSchema);
