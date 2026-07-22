const mongoose = require("mongoose");

/**
 * A live approval running through a chain's steps for one entity instance.
 * `currentStep` (1-based) points at the step awaiting a decision. Terminal
 * status (Approved/Rejected) fires the entity's finalizer exactly once.
 */
const approvalRequestSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true, index: true },
    entityType: { type: String, required: true },
    entityId: { type: mongoose.Schema.Types.ObjectId, required: true },
    requestedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    status: { type: String, enum: ["Pending", "Approved", "Rejected"], default: "Pending", index: true },
    currentStep: { type: Number, default: 1 },
    steps: [
      {
        order: { type: Number, required: true },
        approverRole: { type: String, required: true },
        decision: { type: String, enum: ["Pending", "Approved", "Rejected"], default: "Pending" },
        decidedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
        decidedAt: { type: Date },
        comment: { type: String, trim: true }
      }
    ],
    metadata: { type: mongoose.Schema.Types.Mixed, default: {} }
  },
  { timestamps: true }
);

approvalRequestSchema.index({ companyId: 1, entityType: 1, entityId: 1 });
approvalRequestSchema.index({ companyId: 1, status: 1 });

module.exports = mongoose.model("ApprovalRequest", approvalRequestSchema);
