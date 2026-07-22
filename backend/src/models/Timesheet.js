const mongoose = require("mongoose");

/** Consultant hours for a placement over a period; approved sheets are billable. */
const timesheetSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true, index: true },
    placementId: { type: mongoose.Schema.Types.ObjectId, ref: "Placement", required: true, index: true },
    periodStart: { type: Date, required: true },
    periodEnd: { type: Date, required: true },
    hours: { type: Number, required: true, min: 0 },
    status: { type: String, enum: ["Draft", "Submitted", "Approved", "Rejected"], default: "Draft", index: true },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    invoicedAt: { type: Date, default: null },
    notes: { type: String, trim: true }
  },
  { timestamps: true }
);

timesheetSchema.index({ companyId: 1, placementId: 1, periodStart: 1 });

module.exports = mongoose.model("Timesheet", timesheetSchema);
