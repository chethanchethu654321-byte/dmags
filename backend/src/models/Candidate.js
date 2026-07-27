const mongoose = require("mongoose");

const candidateSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true, index: true },
    jobId: { type: mongoose.Schema.Types.ObjectId, ref: "Job", required: true, index: true },
    fullName: { type: String, required: true, trim: true },
    email: { type: String, required: true, trim: true, lowercase: true },
    phone: { type: String, trim: true },
    skills: [{ type: String, trim: true }],
    experienceYears: { type: Number, default: 0 },
    aiScore: { type: Number, default: 0 },
    // The recruiter who sourced/added this candidate. Nullable: candidates created
    // before recruiter attribution (P1) keep null. Enables per-recruiter analytics.
    sourcedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null, index: true },
    stage: {
      type: String,
      enum: ["Applied", "Screening", "Interview", "Offer", "Hired", "Rejected"],
      default: "Applied"
    }
  },
  { timestamps: true }
);

candidateSchema.index({ companyId: 1, jobId: 1, email: 1 }, { unique: true });
candidateSchema.index({ companyId: 1, phone: 1 }, { sparse: true });
candidateSchema.index({ companyId: 1, createdAt: -1 });

module.exports = mongoose.model("Candidate", candidateSchema);
