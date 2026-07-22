const mongoose = require("mongoose");

/**
 * A finalized (or draft) statutory payslip for one employee for one month.
 * Stores the full computed breakdown so historical payslips are immutable
 * snapshots even if the policy later changes. `locked` freezes the pay cycle.
 */
const payslipSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true, index: true },
    employeeId: { type: mongoose.Schema.Types.ObjectId, ref: "Employee", required: true, index: true },
    month: { type: String, required: true }, // YYYY-MM
    earnings: { type: mongoose.Schema.Types.Mixed, required: true },
    deductions: { type: mongoose.Schema.Types.Mixed, required: true },
    employer: { type: mongoose.Schema.Types.Mixed, required: true },
    netPay: { type: Number, required: true },
    ctcMonthly: { type: Number, required: true },
    esiApplicable: { type: Boolean, default: false },
    tdsProjection: { type: mongoose.Schema.Types.Mixed },
    status: { type: String, enum: ["Draft", "Finalized", "Paid"], default: "Draft" },
    locked: { type: Boolean, default: false },
    generatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" }
  },
  { timestamps: true }
);

payslipSchema.index({ companyId: 1, employeeId: 1, month: 1 }, { unique: true });
payslipSchema.index({ companyId: 1, month: 1 });

module.exports = mongoose.model("Payslip", payslipSchema);
