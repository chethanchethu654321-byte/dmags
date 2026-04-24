const mongoose = require("mongoose");

const appraisalCycleSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true, index: true },
    name: { type: String, required: true, trim: true },
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
    status: { type: String, enum: ["Planned", "Active", "Closed"], default: "Planned" }
  },
  { timestamps: true }
);

module.exports = mongoose.model("AppraisalCycle", appraisalCycleSchema);
