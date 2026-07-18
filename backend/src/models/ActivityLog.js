const mongoose = require("mongoose");

const activityLogSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: "Company", index: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", index: true },
    method: { type: String, required: true },
    path: { type: String, required: true },
    statusCode: { type: Number, required: true },
    durationMs: { type: Number, default: 0 }
  },
  { timestamps: true }
);

activityLogSchema.index({ companyId: 1, createdAt: -1 });

// Retention: request-activity logs expire automatically (default 180 days).
// Note: changing ACTIVITY_LOG_RETENTION_DAYS after first deploy requires
// dropping the old TTL index (Mongo pins expireAfterSeconds at creation).
const retentionDays = Number(process.env.ACTIVITY_LOG_RETENTION_DAYS) || 180;
activityLogSchema.index({ createdAt: 1 }, { expireAfterSeconds: retentionDays * 24 * 60 * 60 });

module.exports = mongoose.model("ActivityLog", activityLogSchema);
