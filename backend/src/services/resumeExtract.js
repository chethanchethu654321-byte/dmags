const path = require("path");

/**
 * Extracts plain text from an uploaded resume file buffer.
 * Supported: PDF, DOCX, TXT. Throws { status, message } style errors the
 * controller converts to 4xx responses.
 */
const SUPPORTED_EXTENSIONS = [".pdf", ".docx", ".txt"];

const badRequest = (message) => {
  const err = new Error(message);
  err.statusCode = 400;
  return err;
};

// Magic-byte signatures. A spoofed extension/MIME cannot route a foreign binary
// into a parser it doesn't match (TOS-022).
const looksLikePdf = (buf) => buf.length > 4 && buf.toString("latin1", 0, 5) === "%PDF-";
// DOCX is a ZIP container: local file header "PK\x03\x04".
const looksLikeZip = (buf) => buf.length > 4 && buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04;
// Reject binary content masquerading as text (NUL byte in the first chunk).
const looksBinary = (buf) => buf.subarray(0, 8000).includes(0x00);

const extractResumeText = async ({ buffer, originalName = "", mimeType = "" }) => {
  if (!buffer || !buffer.length) {
    throw badRequest("Empty file upload");
  }
  const ext = path.extname(String(originalName)).toLowerCase();

  if (ext === ".pdf" || mimeType === "application/pdf") {
    if (!looksLikePdf(buffer)) {
      throw badRequest("File does not appear to be a valid PDF.");
    }
    // pdf-parse v2 exposes a class-based API (new PDFParse(...).getText()),
    // unlike the v1 callable default export.
    const { PDFParse } = require("pdf-parse");
    let parser;
    try {
      parser = new PDFParse({ data: buffer });
      const data = await parser.getText();
      return String(data.text || "")
        .replace(/^-- \d+ of \d+ --$/gm, "") // strip page-number separators
        .trim();
    } catch {
      throw badRequest("Could not read this PDF. Export it again or paste the resume text manually.");
    } finally {
      if (parser && typeof parser.destroy === "function") {
        await parser.destroy().catch(() => {});
      }
    }
  }

  if (
    ext === ".docx" ||
    mimeType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  ) {
    if (!looksLikeZip(buffer)) {
      throw badRequest("File does not appear to be a valid Word (.docx) document.");
    }
    const mammoth = require("mammoth");
    try {
      const result = await mammoth.extractRawText({ buffer });
      return String(result.value || "").trim();
    } catch {
      throw badRequest("Could not read this DOCX file. Save it again or paste the resume text manually.");
    }
  }

  if (ext === ".txt" || mimeType.startsWith("text/")) {
    if (looksBinary(buffer)) {
      throw badRequest("File does not appear to be plain text.");
    }
    return buffer.toString("utf8").trim();
  }

  throw badRequest(`Unsupported file type. Upload one of: ${SUPPORTED_EXTENSIONS.join(", ")}`);
};

module.exports = { extractResumeText, SUPPORTED_EXTENSIONS };
