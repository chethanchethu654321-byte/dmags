const mongoose = require("mongoose");

const ratingSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true, index: true },
    cycleId: { type: mongoose.Schema.Types.ObjectId, ref: "AppraisalCycle", required: true, index: true },
    employeeId: { type: mongoose.Schema.Types.ObjectId, ref: "Employee", required: true, index: true },
    reviewerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    score: { type: Number, required: true, min: 1, max: 5 },
    feedback: { type: String, trim: true }
  },
  { timestamps: true }
);

ratingSchema.index({ companyId: 1, cycleId: 1, employeeId: 1, reviewerId: 1 }, { unique: true });

module.exports = mongoose.model("Rating", ratingSchema);
