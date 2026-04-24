const mongoose = require("mongoose");

const payrollComponentSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true, index: true },
    employeeId: { type: mongoose.Schema.Types.ObjectId, ref: "Employee", required: true, index: true },
    month: { type: String, required: true },
    name: { type: String, required: true, trim: true },
    componentType: { type: String, enum: ["Earning", "Deduction"], required: true },
    amount: { type: Number, required: true, min: 0 },
    isVariable: { type: Boolean, default: true }
  },
  { timestamps: true }
);

payrollComponentSchema.index({ companyId: 1, employeeId: 1, month: 1 });

module.exports = mongoose.model("PayrollComponent", payrollComponentSchema);
