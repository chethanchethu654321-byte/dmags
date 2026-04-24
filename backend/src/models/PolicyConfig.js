const mongoose = require("mongoose");

const policyConfigSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true, index: true, unique: true },
    leavePolicy: {
      annual: { type: Number, default: 12 },
      sick: { type: Number, default: 8 },
      casual: { type: Number, default: 6 }
    },
    attendancePolicy: {
      checkInGraceMinutes: { type: Number, default: 15 },
      minWorkHours: { type: Number, default: 8 }
    },
    reimbursementPolicy: {
      monthlyLimit: { type: Number, default: 10000 },
      requiresReceiptAbove: { type: Number, default: 1000 }
    }
  },
  { timestamps: true }
);

module.exports = mongoose.model("PolicyConfig", policyConfigSchema);
