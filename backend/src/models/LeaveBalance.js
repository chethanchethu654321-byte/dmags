const mongoose = require("mongoose");

const leaveBalanceSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true, index: true },
    employeeId: { type: mongoose.Schema.Types.ObjectId, ref: "Employee", required: true, index: true },
    leaveType: { type: String, enum: ["Annual", "Sick", "Casual"], required: true },
    year: { type: Number, required: true },
    allocated: { type: Number, default: 12, min: 0 },
    used: { type: Number, default: 0, min: 0 },
    /** Months (YYYY-MM) already accrued, so the accrual job is idempotent. */
    accruedMonths: { type: [String], default: [] }
  },
  { timestamps: true }
);

leaveBalanceSchema.index({ companyId: 1, employeeId: 1, leaveType: 1, year: 1 }, { unique: true });

module.exports = mongoose.model("LeaveBalance", leaveBalanceSchema);
