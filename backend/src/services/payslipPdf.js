const PDFDocument = require("pdfkit");

const money = (n) => Number(n || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Renders a statutory payslip to a PDF buffer. */
const buildPayslipPdfBuffer = ({ companyName, employee, payslip }) =>
  new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 50 });
    const chunks = [];
    doc.on("data", (c) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    doc.fontSize(18).text(companyName || "TalentOS", { align: "left" });
    doc.fontSize(10).fillColor("#666").text(`Payslip — ${payslip.month}`, { align: "left" });
    doc.fillColor("#000").moveDown(0.8);

    doc.fontSize(10);
    doc.text(`Employee: ${employee?.name || ""} (${employee?.employeeCode || ""})`);
    doc.text(`Status: ${payslip.status}${payslip.locked ? " · Locked" : ""}`);
    doc.moveDown(0.6);

    const row = (label, value) => {
      const y = doc.y;
      doc.text(label, 50, y, { width: 300 });
      doc.text(money(value), 350, y, { width: 150, align: "right" });
      doc.moveDown(0.3);
    };

    doc.fontSize(12).text("Earnings");
    doc.fontSize(10);
    row("Basic", payslip.earnings.basic);
    row("HRA", payslip.earnings.hra);
    if (payslip.earnings.da) row("DA", payslip.earnings.da);
    row("Special Allowance", payslip.earnings.specialAllowance);
    if (payslip.earnings.otherAllowances) row("Other Allowances", payslip.earnings.otherAllowances);
    row("Gross", payslip.earnings.gross);
    doc.moveDown(0.5);

    doc.fontSize(12).text("Deductions");
    doc.fontSize(10);
    row("PF (employee)", payslip.deductions.pfEmployee);
    row("ESI (employee)", payslip.deductions.esiEmployee);
    row("Professional Tax", payslip.deductions.professionalTax);
    row("TDS (provisional)", payslip.deductions.tds);
    row("Total Deductions", payslip.deductions.total);
    doc.moveDown(0.5);

    doc.fontSize(13).text(`Net Pay: ${money(payslip.netPay)}`, { align: "left" });
    doc.moveDown(0.6);
    doc.fontSize(8).fillColor("#888").text(
      "Provisional statutory computation using configurable FY2025-26 defaults. Not tax advice; " +
        "figures (especially TDS) must be validated by a qualified payroll professional / CA.",
      { align: "left" }
    );

    doc.end();
  });

module.exports = { buildPayslipPdfBuffer };
