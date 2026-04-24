const mongoose = require("mongoose");

const lineItemSchema = new mongoose.Schema(
  {
    description: { type: String, required: true },
    quantity: { type: Number, default: 1 },
    unitAmount: { type: Number, required: true },
    amount: { type: Number, required: true }
  },
  { _id: false }
);

const invoiceSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true, index: true },
    number: { type: String, required: true },
    currency: { type: String, default: "USD", uppercase: true },
    subtotal: { type: Number, required: true },
    tax: { type: Number, default: 0 },
    total: { type: Number, required: true },
    status: { type: String, enum: ["draft", "open", "paid", "void"], default: "paid" },
    provider: { type: String, enum: ["manual", "stripe", "razorpay"], default: "manual" },
    externalId: { type: String, default: "" },
    lineItems: [lineItemSchema],
    paidAt: { type: Date },
    billingEmail: { type: String, default: "" },
    pdfBuffer: { type: Buffer }
  },
  { timestamps: true }
);

invoiceSchema.index({ companyId: 1, number: 1 }, { unique: true });

module.exports = mongoose.model("Invoice", invoiceSchema);
