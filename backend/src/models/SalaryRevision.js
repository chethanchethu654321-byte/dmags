const mongoose = require("mongoose");

const salaryRevisionSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true, index: true },
    employeeId: { type: mongoose.Schema.Types.ObjectId, ref: "Employee", required: true, index: true },
    previousSalary: { type: Number, required: true, min: 0 },
    revisedSalary: { type: Number, required: true, min: 0 },
    effectiveFrom: { type: Date, required: true },
    reason: { type: String, trim: true },
    revisedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true }
  },
  { timestamps: true }
);

module.exports = mongoose.model("SalaryRevision", salaryRevisionSchema);
