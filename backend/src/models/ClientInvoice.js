const mongoose = require("mongoose");

/** Invoice raised to a client, generated from an approved timesheet at the bill rate. */
const clientInvoiceSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true, index: true },
    clientId: { type: mongoose.Schema.Types.ObjectId, ref: "Client", required: true, index: true },
    placementId: { type: mongoose.Schema.Types.ObjectId, ref: "Placement", required: true },
    timesheetId: { type: mongoose.Schema.Types.ObjectId, ref: "Timesheet", required: true, unique: true },
    number: { type: String, required: true },
    periodStart: { type: Date, required: true },
    periodEnd: { type: Date, required: true },
    hours: { type: Number, required: true, min: 0 },
    billRate: { type: Number, required: true, min: 0 },
    payRate: { type: Number, required: true, min: 0 },
    amount: { type: Number, required: true, min: 0 },
    marginAmount: { type: Number, required: true },
    currency: { type: String, default: "INR", uppercase: true, maxlength: 3 },
    status: { type: String, enum: ["Draft", "Sent", "Paid"], default: "Draft", index: true }
  },
  { timestamps: true }
);

clientInvoiceSchema.index({ companyId: 1, createdAt: -1 });

module.exports = mongoose.model("ClientInvoice", clientInvoiceSchema);
