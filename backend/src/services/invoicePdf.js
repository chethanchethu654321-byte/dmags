const PDFDocument = require("pdfkit");

const buildInvoicePdfBuffer = ({ companyName, invoice }) =>
  new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 50 });
    const chunks = [];
    doc.on("data", (c) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    doc.fontSize(20).text("DMAG TalentOS", { continued: false });
    doc.moveDown(0.5);
    doc.fontSize(10).fillColor("#444").text("Invoice", { align: "right" });
    doc.fillColor("#000");

    doc.moveDown();
    doc.fontSize(12).text(companyName || "Customer");
    doc.fontSize(10).text(`Invoice #: ${invoice.number}`);
    doc.text(`Date: ${new Date(invoice.createdAt || Date.now()).toISOString().slice(0, 10)}`);
    doc.text(`Status: ${invoice.status}`);
    doc.moveDown();

    doc.fontSize(11).text("Description", 50, doc.y, { width: 260, continued: true });
    doc.text("Amount", 320, doc.y - doc.currentLineHeight(), { width: 100, align: "right" });
    doc.moveDown(0.5);
    doc.moveTo(50, doc.y).lineTo(420, doc.y).stroke("#ddd");
    doc.moveDown(0.3);

    (invoice.lineItems || []).forEach((line) => {
      doc.fontSize(10).text(line.description, 50, doc.y, { width: 260 });
      const y = doc.y;
      doc.text(Number(line.amount).toFixed(2), 320, y - doc.currentLineHeight(), { width: 100, align: "right" });
      doc.moveDown(0.4);
    });

    doc.moveDown();
    doc.fontSize(11).text(`Subtotal: ${invoice.currency} ${Number(invoice.subtotal).toFixed(2)}`, { align: "right" });
    doc.text(`Tax: ${invoice.currency} ${Number(invoice.tax || 0).toFixed(2)}`, { align: "right" });
    doc.fontSize(12).text(`Total: ${invoice.currency} ${Number(invoice.total).toFixed(2)}`, { align: "right" });

    doc.end();
  });

module.exports = { buildInvoicePdfBuffer };
