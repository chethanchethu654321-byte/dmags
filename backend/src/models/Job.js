const mongoose = require("mongoose");

const jobSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true, index: true },
    title: { type: String, required: true, trim: true },
    description: { type: String, required: true },
    department: { type: String, trim: true },
    status: { type: String, enum: ["Open", "Closed", "Paused"], default: "Open" },
    assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    // Recruiters assigned to work this job by the HR Manager. Multiple allowed and
    // reassignable anytime (P3). Legacy single `assignedTo` retained for compatibility.
    assignedRecruiters: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
    // Optional: the client this requirement is being filled for (staffing/agency use).
    clientId: { type: mongoose.Schema.Types.ObjectId, ref: "Client", index: true }
  },
  { timestamps: true }
);

jobSchema.index({ companyId: 1, createdAt: -1 });

module.exports = mongoose.model("Job", jobSchema);
