const mongoose = require("mongoose");

const reimbursementSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true, index: true },
    employeeId: { type: mongoose.Schema.Types.ObjectId, ref: "Employee", required: true, index: true },
    title: { type: String, required: true, trim: true },
    amount: { type: Number, required: true, min: 0 },
    expenseDate: { type: Date, required: true },
    receiptUrl: { type: String, trim: true },
    status: { type: String, enum: ["Pending", "Approved", "Rejected", "Paid"], default: "Pending" },
    remarks: { type: String, trim: true }
  },
  { timestamps: true }
);

reimbursementSchema.index({ companyId: 1, employeeId: 1, status: 1 });
reimbursementSchema.index({ companyId: 1, createdAt: -1 });

module.exports = mongoose.model("Reimbursement", reimbursementSchema);
