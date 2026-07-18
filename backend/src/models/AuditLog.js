const mongoose = require("mongoose");

const auditLogSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: "Company", index: true },
    actorUserId: { type: mongoose.Schema.Types.ObjectId, ref: "User", index: true },
    action: { type: String, required: true, index: true },
    resourceType: { type: String, default: "" },
    resourceId: { type: String, default: "" },
    metadata: { type: mongoose.Schema.Types.Mixed, default: {} },
    ip: { type: String, default: "" },
    userAgent: { type: String, default: "" }
  },
  { timestamps: true }
);

auditLogSchema.index({ companyId: 1, createdAt: -1 });

// Retention: audit events are kept ~13 months by default for compliance review.
// Changing AUDIT_LOG_RETENTION_DAYS after first deploy requires dropping the
// old TTL index (Mongo pins expireAfterSeconds at creation).
const retentionDays = Number(process.env.AUDIT_LOG_RETENTION_DAYS) || 400;
auditLogSchema.index({ createdAt: 1 }, { expireAfterSeconds: retentionDays * 24 * 60 * 60 });

module.exports = mongoose.model("AuditLog", auditLogSchema);
