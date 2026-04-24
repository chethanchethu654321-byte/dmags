const mongoose = require("mongoose");

const leaveSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true, index: true },
    employeeId: { type: mongoose.Schema.Types.ObjectId, ref: "Employee", required: true },
    leaveType: { type: String, enum: ["Annual", "Sick", "Casual"], default: "Annual" },
    fromDate: { type: String, required: true },
    toDate: { type: String, required: true },
    days: { type: Number, default: 1, min: 1 },
    reason: { type: String, required: true, trim: true },
    status: { type: String, enum: ["Pending", "Approved", "Rejected"], default: "Pending" }
  },
  { timestamps: true }
);

leaveSchema.index({ companyId: 1, employeeId: 1, status: 1, fromDate: -1 });
leaveSchema.index({ companyId: 1, createdAt: -1 });

module.exports = mongoose.model("Leave", leaveSchema);
