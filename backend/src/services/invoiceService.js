const mongoose = require("mongoose");
const Invoice = require("../models/Invoice");
const Company = require("../models/Company");
const InvoiceCounter = require("../models/InvoiceCounter");
const { buildInvoicePdfBuffer } = require("./invoicePdf");

const nextInvoiceNumber = async (companyId) => {
  const oid = typeof companyId === "string" ? new mongoose.Types.ObjectId(companyId) : companyId;
  const counter = await InvoiceCounter.findOneAndUpdate(
    { companyId: oid },
    { $inc: { seq: 1 } },
    { new: true, upsert: true, setDefaultsOnInsert: true }
  );
  const n = counter.seq || 1;
  return `INV-${String(n).padStart(6, "0")}`;
};

const createPaidInvoice = async ({
  companyId,
  currency,
  total,
  subtotal: subtotalIn,
  tax: taxIn,
  lineItems,
  provider,
  externalId,
  billingEmail,
  skipPdf = true
}) => {
  if (externalId) {
    const dup = await Invoice.findOne({ companyId, provider, externalId }).lean();
    if (dup) return dup;
  }
  const oid = companyId;
  const number = await nextInvoiceNumber(oid);

  const lineSum = (lineItems || []).reduce((s, l) => s + Number(l.amount || 0), 0);
  let subtotal = subtotalIn != null ? Number(subtotalIn) : lineSum;
  let tax = taxIn != null ? Number(taxIn) : 0;
  const totalNum = Number(total);

  if (!Number.isFinite(subtotal)) subtotal = lineSum;
  if (!Number.isFinite(tax)) tax = 0;
  if (Math.abs(totalNum - (subtotal + tax)) > 0.05) {
    tax = Math.max(0, Math.round((totalNum - subtotal) * 100) / 100);
  }

  const inv = await Invoice.create({
    companyId: oid,
    number,
    currency: (currency || "USD").toUpperCase(),
    subtotal,
    tax,
    total: totalNum,
    status: "paid",
    provider,
    externalId: externalId || "",
    lineItems: lineItems || [],
    paidAt: new Date(),
    billingEmail: billingEmail || ""
  });

  if (!skipPdf) {
    const company = await Company.findById(companyId).select("name").lean();
    const pdfBuffer = await buildInvoicePdfBuffer({
      companyName: company?.name || "Customer",
      invoice: { ...inv.toObject(), createdAt: inv.createdAt }
    });
    inv.pdfBuffer = pdfBuffer;
    await inv.save();
  }

  return inv;
};

const ensureInvoicePdf = async (invoiceDoc) => {
  if (invoiceDoc.pdfBuffer && invoiceDoc.pdfBuffer.length) return invoiceDoc;
  const company = await Company.findById(invoiceDoc.companyId).select("name").lean();
  const pdfBuffer = await buildInvoicePdfBuffer({
    companyName: company?.name || "Customer",
    invoice: { ...invoiceDoc.toObject(), createdAt: invoiceDoc.createdAt }
  });
  invoiceDoc.pdfBuffer = pdfBuffer;
  await invoiceDoc.save();
  return invoiceDoc;
};

module.exports = { createPaidInvoice, ensureInvoicePdf, nextInvoiceNumber };
