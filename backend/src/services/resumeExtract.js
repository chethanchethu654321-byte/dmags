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

const extractResumeText = async ({ buffer, originalName = "", mimeType = "" }) => {
  if (!buffer || !buffer.length) {
    throw badRequest("Empty file upload");
  }
  const ext = path.extname(String(originalName)).toLowerCase();

  if (ext === ".pdf" || mimeType === "application/pdf") {
    const pdfParse = require("pdf-parse");
    try {
      const data = await pdfParse(buffer);
      return String(data.text || "").trim();
    } catch {
      throw badRequest("Could not read this PDF. Export it again or paste the resume text manually.");
    }
  }

  if (
    ext === ".docx" ||
    mimeType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  ) {
    const mammoth = require("mammoth");
    try {
      const result = await mammoth.extractRawText({ buffer });
      return String(result.value || "").trim();
    } catch {
      throw badRequest("Could not read this DOCX file. Save it again or paste the resume text manually.");
    }
  }

  if (ext === ".txt" || mimeType.startsWith("text/")) {
    return buffer.toString("utf8").trim();
  }

  throw badRequest(`Unsupported file type. Upload one of: ${SUPPORTED_EXTENSIONS.join(", ")}`);
};

module.exports = { extractResumeText, SUPPORTED_EXTENSIONS };
