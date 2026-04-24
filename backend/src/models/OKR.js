const mongoose = require("mongoose");

const keyResultSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    targetValue: { type: Number, required: true, min: 0 },
    currentValue: { type: Number, default: 0, min: 0 }
  },
  { _id: false }
);

const okrSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true, index: true },
    employeeId: { type: mongoose.Schema.Types.ObjectId, ref: "Employee", required: true, index: true },
    title: { type: String, required: true, trim: true },
    quarter: { type: String, required: true },
    status: { type: String, enum: ["Draft", "Active", "Completed"], default: "Active" },
    keyResults: [keyResultSchema]
  },
  { timestamps: true }
);

module.exports = mongoose.model("OKR", okrSchema);
