const mongoose = require("mongoose");

const invoiceCounterSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true, unique: true },
    seq: { type: Number, default: 0 }
  },
  { timestamps: true }
);

module.exports = mongoose.model("InvoiceCounter", invoiceCounterSchema);
