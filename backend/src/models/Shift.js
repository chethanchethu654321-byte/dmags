const mongoose = require("mongoose");

const shiftSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true, index: true },
    employeeId: { type: mongoose.Schema.Types.ObjectId, ref: "Employee", required: true, index: true },
    shiftDate: { type: Date, required: true },
    startTime: { type: String, required: true },
    endTime: { type: String, required: true },
    shiftType: { type: String, enum: ["General", "Morning", "Evening", "Night"], default: "General" }
  },
  { timestamps: true }
);

shiftSchema.index({ companyId: 1, employeeId: 1, shiftDate: 1 }, { unique: true });

module.exports = mongoose.model("Shift", shiftSchema);
