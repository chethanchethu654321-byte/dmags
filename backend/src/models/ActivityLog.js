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

module.exports = mongoose.model("ActivityLog", activityLogSchema);
