const mongoose = require("mongoose");

/** End client a consultant is deployed to (staffing / C2H). */
const clientSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true, index: true },
    name: { type: String, required: true, trim: true },
    code: { type: String, trim: true },
    contactName: { type: String, trim: true },
    contactEmail: { type: String, trim: true, lowercase: true },
    contactPhone: { type: String, trim: true },
    address: { type: String, trim: true },
    netTermsDays: { type: Number, default: 30, min: 0 },
    status: { type: String, enum: ["Active", "Inactive"], default: "Active", index: true }
  },
  { timestamps: true }
);

clientSchema.index({ companyId: 1, name: 1 });

module.exports = mongoose.model("Client", clientSchema);
