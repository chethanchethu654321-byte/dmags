const mongoose = require("mongoose");

/**
 * Employee/candidate document vault. The binary is stored inline (capped at
 * 10 MB, under Mongo's 16 MB document limit) for a first-party MVP; the storage
 * layer can move to S3/GridFS later without changing the API. Metadata queries
 * never select `data`, so listings stay light.
 */
const documentSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true, index: true },
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    employeeId: { type: mongoose.Schema.Types.ObjectId, ref: "Employee", index: true },
    candidateId: { type: mongoose.Schema.Types.ObjectId, ref: "Candidate", index: true },
    jobId: { type: mongoose.Schema.Types.ObjectId, ref: "Job", index: true },
    category: {
      type: String,
      enum: ["ID", "Contract", "Resume", "Offer", "Certificate", "JD", "Other"],
      default: "Other"
    },
    fileName: { type: String, required: true, trim: true },
    mimeType: { type: String, required: true },
    size: { type: Number, required: true, min: 0 },
    data: { type: Buffer, required: true, select: false }
  },
  { timestamps: true }
);

documentSchema.index({ companyId: 1, createdAt: -1 });

module.exports = mongoose.model("Document", documentSchema);
