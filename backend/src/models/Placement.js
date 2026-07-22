const mongoose = require("mongoose");

/**
 * A consultant's deployment/engagement at a client. The margin (bill − pay) is
 * the core staffing metric. Status drives bench management: a consultant with
 * no Active placement is "on the bench".
 */
const placementSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true, index: true },
    employeeId: { type: mongoose.Schema.Types.ObjectId, ref: "Employee", required: true, index: true },
    clientId: { type: mongoose.Schema.Types.ObjectId, ref: "Client", required: true, index: true },
    vendorId: { type: mongoose.Schema.Types.ObjectId, ref: "Vendor" },
    role: { type: String, trim: true },
    rateType: { type: String, enum: ["Hourly", "Monthly"], default: "Hourly" },
    currency: { type: String, default: "INR", uppercase: true, maxlength: 3 },
    billRate: { type: Number, required: true, min: 0 }, // charged to client
    payRate: { type: Number, required: true, min: 0 }, // paid to consultant
    startDate: { type: Date, required: true },
    endDate: { type: Date },
    status: { type: String, enum: ["Active", "Ended", "Converted"], default: "Active", index: true },
    c2hConvertedDate: { type: Date },
    notes: { type: String, trim: true }
  },
  { timestamps: true }
);

placementSchema.index({ companyId: 1, status: 1 });

// Convenience virtuals for margin (not persisted; computed on read).
placementSchema.virtual("margin").get(function margin() {
  return Math.round((this.billRate - this.payRate) * 100) / 100;
});
placementSchema.virtual("marginPercent").get(function marginPercent() {
  if (!this.billRate) return 0;
  return Math.round(((this.billRate - this.payRate) / this.billRate) * 1000) / 10;
});
placementSchema.set("toJSON", { virtuals: true });
placementSchema.set("toObject", { virtuals: true });

module.exports = mongoose.model("Placement", placementSchema);
