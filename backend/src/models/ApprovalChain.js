const mongoose = require("mongoose");

/**
 * Configurable multi-step approval chain for an entity type in a tenant. Steps
 * are approved in `order`; each step is satisfied by any user holding
 * `approverRole`. One chain per (companyId, entityType).
 */
const approvalChainSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true, index: true },
    entityType: { type: String, enum: ["leave", "reimbursement", "offer", "payroll"], required: true },
    steps: [
      {
        order: { type: Number, required: true, min: 1 },
        approverRole: { type: String, enum: ["Admin", "HR", "Recruiter"], required: true },
        name: { type: String, trim: true }
      }
    ],
    active: { type: Boolean, default: true }
  },
  { timestamps: true }
);

approvalChainSchema.index({ companyId: 1, entityType: 1 }, { unique: true });

module.exports = mongoose.model("ApprovalChain", approvalChainSchema);
