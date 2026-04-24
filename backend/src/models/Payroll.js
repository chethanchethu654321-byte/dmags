const mongoose = require("mongoose");

const payrollSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true, index: true },
    employeeId: { type: mongoose.Schema.Types.ObjectId, ref: "Employee", required: true },
    month: { type: String, required: true },
    baseSalary: { type: Number, required: true, default: 0 },
    deductions: { type: Number, default: 0 },
    bonus: { type: Number, default: 0 },
    netPay: { type: Number, required: true, default: 0 },
    breakdown: {
      type: mongoose.Schema.Types.Mixed,
      default: undefined
    },
    status: { type: String, enum: ["Draft", "Paid"], default: "Draft" }
  },
  { timestamps: true }
);

payrollSchema.index({ companyId: 1, employeeId: 1, month: 1 }, { unique: true });
payrollSchema.index({ companyId: 1, createdAt: -1 });

module.exports = mongoose.model("Payroll", payrollSchema);
