const mongoose = require("mongoose");

const pipelineEntrySchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true, index: true },
    candidateId: { type: mongoose.Schema.Types.ObjectId, ref: "Candidate", required: true },
    fromStage: { type: String, required: true },
    toStage: { type: String, required: true },
    note: { type: String, trim: true },
    movedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true }
  },
  { timestamps: true }
);

module.exports = mongoose.model("PipelineEntry", pipelineEntrySchema);
