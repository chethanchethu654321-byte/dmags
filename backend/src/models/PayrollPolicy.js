const mongoose = require("mongoose");

/**
 * Per-company statutory payroll configuration (India). One document per tenant.
 * Stored as flexible sub-objects so an admin can override any rate/ceiling/slab
 * as the law (or their state's Professional Tax) changes, without a code deploy.
 * Defaults live in services/statutoryPayroll.js (DEFAULT_POLICY).
 */
const payrollPolicySchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true, unique: true, index: true },
    country: { type: String, default: "IN" },
    pf: { type: mongoose.Schema.Types.Mixed },
    esi: { type: mongoose.Schema.Types.Mixed },
    professionalTax: { type: mongoose.Schema.Types.Mixed },
    tds: { type: mongoose.Schema.Types.Mixed },
    /** Standard CTC → structure derivation percentages when no explicit structure. */
    derivation: {
      basicPercent: { type: Number, default: 50 },
      hraPercentOfBasic: { type: Number, default: 40 }
    }
  },
  { timestamps: true }
);

module.exports = mongoose.model("PayrollPolicy", payrollPolicySchema);
