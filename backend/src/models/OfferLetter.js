const mongoose = require("mongoose");

const offerLetterSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true, index: true },
    candidateId: { type: mongoose.Schema.Types.ObjectId, ref: "Candidate", required: true, index: true },
    employeeId: { type: mongoose.Schema.Types.ObjectId, ref: "Employee" },
    offeredRole: { type: String, required: true, trim: true },
    ctc: { type: Number, required: true, min: 0 },
    joiningDate: { type: Date, required: true },
    content: { type: String, required: true },
    status: { type: String, enum: ["Draft", "Sent", "Accepted", "Declined"], default: "Draft" }
  },
  { timestamps: true }
);

module.exports = mongoose.model("OfferLetter", offerLetterSchema);
