const path = require("path");
const Document = require("../models/Document");
const Employee = require("../models/Employee");
const { recordAudit } = require("../services/auditService");
const { parseListPagination } = require("../utils/listPagination");

// Allowlisted document types (extension + basic magic-byte sanity).
const ALLOWED_EXT = new Set([".pdf", ".png", ".jpg", ".jpeg", ".docx", ".txt"]);

const looksConsistent = (buf, ext) => {
  if (ext === ".pdf") return buf.length > 4 && buf.toString("latin1", 0, 5) === "%PDF-";
  if (ext === ".png") return buf.length > 8 && buf[0] === 0x89 && buf[1] === 0x50;
  if (ext === ".jpg" || ext === ".jpeg") return buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8;
  if (ext === ".docx") return buf.length > 4 && buf[0] === 0x50 && buf[1] === 0x4b; // zip
  return true; // txt and others: no signature
};

/** Employees may only see documents linked to their own employee record. */
const scopeForRole = async (req) => {
  const filter = { companyId: req.user.companyId };
  if (req.user.role === "Employee") {
    const self = await Employee.findOne({ companyId: req.user.companyId, userId: req.user.userId })
      .select("_id")
      .lean();
    if (!self) return null;
    filter.employeeId = self._id;
  }
  return filter;
};

const uploadDocument = async (req, res) => {
  if (!req.file) return res.status(400).json({ message: "Attach a file in the 'file' field" });
  const ext = path.extname(req.file.originalname || "").toLowerCase();
  if (!ALLOWED_EXT.has(ext)) {
    return res.status(400).json({ message: `Unsupported file type. Allowed: ${[...ALLOWED_EXT].join(", ")}` });
  }
  if (!looksConsistent(req.file.buffer, ext)) {
    return res.status(400).json({ message: "File contents do not match its extension." });
  }

  // If linked to an employee/candidate, that record must be in this tenant.
  const { employeeId, candidateId, category } = req.body || {};
  if (employeeId) {
    const emp = await Employee.findOne({ _id: employeeId, companyId: req.user.companyId }).select("_id").lean();
    if (!emp) return res.status(404).json({ message: "Employee not found in this tenant" });
  }

  const doc = await Document.create({
    companyId: req.user.companyId,
    uploadedBy: req.user.userId,
    employeeId: employeeId || undefined,
    candidateId: candidateId || undefined,
    category: category || "Other",
    fileName: req.file.originalname,
    mimeType: req.file.mimetype || "application/octet-stream",
    size: req.file.size,
    data: req.file.buffer
  });

  await recordAudit({
    companyId: req.user.companyId,
    actorUserId: req.user.userId,
    action: "document.uploaded",
    resourceType: "Document",
    resourceId: doc._id,
    metadata: { category: doc.category, fileName: doc.fileName },
    req
  });

  return res.status(201).json({
    id: doc._id,
    fileName: doc.fileName,
    category: doc.category,
    size: doc.size,
    employeeId: doc.employeeId,
    createdAt: doc.createdAt
  });
};

const listDocuments = async (req, res) => {
  const filter = await scopeForRole(req);
  if (!filter) return res.json({ page: 1, limit: 20, total: 0, data: [] });
  if (req.query.employeeId && req.user.role !== "Employee") filter.employeeId = String(req.query.employeeId);

  const { page, limit, skip } = parseListPagination(req.query);
  const [data, total] = await Promise.all([
    Document.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(), // `data` excluded by select:false
    Document.countDocuments(filter)
  ]);
  return res.json({ page, limit, total, data });
};

const downloadDocument = async (req, res) => {
  const filter = await scopeForRole(req);
  if (!filter) return res.status(403).json({ message: "Forbidden" });
  filter._id = req.params.id;

  const doc = await Document.findOne(filter).select("+data").lean();
  if (!doc) return res.status(404).json({ message: "Document not found" });

  res.setHeader("Content-Type", doc.mimeType);
  res.setHeader("Content-Disposition", `attachment; filename="${doc.fileName.replace(/"/g, "")}"`);
  return res.send(doc.data);
};

const deleteDocument = async (req, res) => {
  // Only Admin/HR can delete (route enforces roles); scope to tenant.
  const doc = await Document.findOneAndDelete({ _id: req.params.id, companyId: req.user.companyId });
  if (!doc) return res.status(404).json({ message: "Document not found" });
  await recordAudit({
    companyId: req.user.companyId,
    actorUserId: req.user.userId,
    action: "document.deleted",
    resourceType: "Document",
    resourceId: doc._id,
    metadata: { fileName: doc.fileName },
    req
  });
  return res.json({ message: "Document deleted" });
};

module.exports = { uploadDocument, listDocuments, downloadDocument, deleteDocument };
