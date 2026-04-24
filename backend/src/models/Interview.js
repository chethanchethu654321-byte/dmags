const mongoose = require("mongoose");

const interviewSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true, index: true },
    candidateId: { type: mongoose.Schema.Types.ObjectId, ref: "Candidate", required: true, index: true },
    jobId: { type: mongoose.Schema.Types.ObjectId, ref: "Job", required: true },
    interviewerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    scheduledAt: { type: Date, required: true },
    durationMinutes: { type: Number, default: 60, min: 15, max: 480 },
    timezone: { type: String, trim: true, default: "UTC" },
    mode: { type: String, enum: ["In-Person", "Virtual", "Phone"], default: "Virtual" },
    meetingLink: { type: String, trim: true },
    status: { type: String, enum: ["Scheduled", "Completed", "Cancelled"], default: "Scheduled" },
    notes: { type: String, trim: true },
    aiQuestions: [{ type: String }]
  },
  { timestamps: true }
);

interviewSchema.index({ companyId: 1, interviewerId: 1, scheduledAt: 1 });
interviewSchema.index({ companyId: 1, createdAt: -1 });

module.exports = mongoose.model("Interview", interviewSchema);
