const mongoose = require("mongoose");

const holidaySchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true, index: true },
    name: { type: String, required: true, trim: true },
    date: { type: Date, required: true },
    type: { type: String, enum: ["National", "Regional", "Company"], default: "Company" },
    description: { type: String, trim: true }
  },
  { timestamps: true }
);

holidaySchema.index({ companyId: 1, date: 1 }, { unique: true });

module.exports = mongoose.model("Holiday", holidaySchema);
