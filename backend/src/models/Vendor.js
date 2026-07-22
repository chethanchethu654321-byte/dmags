const mongoose = require("mongoose");

/** Sourcing vendor / implementation partner (supply side of staffing). */
const vendorSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true, index: true },
    name: { type: String, required: true, trim: true },
    contactName: { type: String, trim: true },
    contactEmail: { type: String, trim: true, lowercase: true },
    contactPhone: { type: String, trim: true },
    status: { type: String, enum: ["Active", "Inactive"], default: "Active", index: true }
  },
  { timestamps: true }
);

vendorSchema.index({ companyId: 1, name: 1 });

module.exports = mongoose.model("Vendor", vendorSchema);
