const PDFDocument = require("pdfkit");

/**
 * Renders a branded offer letter to a PDF buffer. Uses the candidate/company/
 * offer fields already stored; the free-text `content` becomes the body.
 */
const buildOfferPdfBuffer = ({ companyName, candidateName, offer }) =>
  new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 60 });
    const chunks = [];
    doc.on("data", (c) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    doc.fontSize(20).text(companyName || "TalentOS", { align: "left" });
    doc.moveDown(0.3);
    doc.fontSize(10).fillColor("#666").text("Offer Letter", { align: "left" });
    doc.fillColor("#000");
    doc.moveDown(1);

    doc.fontSize(10).text(`Date: ${new Date(offer.createdAt || Date.now()).toISOString().slice(0, 10)}`);
    doc.moveDown(0.8);

    doc.fontSize(12).text(`Dear ${candidateName || "Candidate"},`);
    doc.moveDown(0.6);
    doc
      .fontSize(11)
      .text(
        `We are pleased to offer you the position of ${offer.offeredRole} at ${companyName || "our company"}.`,
        { align: "left" }
      );
    doc.moveDown(0.4);
    doc.text(`Annual CTC: ${Number(offer.ctc).toLocaleString()}`);
    doc.text(`Proposed joining date: ${new Date(offer.joiningDate).toISOString().slice(0, 10)}`);
    doc.text(`Offer status: ${offer.status}`);
    doc.moveDown(0.8);

    if (offer.content) {
      doc.fontSize(11).text(String(offer.content), { align: "left" });
      doc.moveDown(0.8);
    }

    doc.text("We look forward to welcoming you to the team.");
    doc.moveDown(1.5);
    doc.text("Sincerely,");
    doc.text(companyName || "TalentOS");

    doc.end();
  });

module.exports = { buildOfferPdfBuffer };
