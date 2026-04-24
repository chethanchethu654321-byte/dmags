const mongoose = require("mongoose");

const bonusSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true, index: true },
    employeeId: { type: mongoose.Schema.Types.ObjectId, ref: "Employee", required: true, index: true },
    month: { type: String, required: true },
    amount: { type: Number, required: true, min: 0 },
    reason: { type: String, trim: true },
    grantedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true }
  },
  { timestamps: true }
);

bonusSchema.index({ companyId: 1, employeeId: 1, month: 1 });

module.exports = mongoose.model("Bonus", bonusSchema);
