const Job = require("../models/Job");
const Candidate = require("../models/Candidate");
const Client = require("../models/Client");
const Document = require("../models/Document");
const User = require("../models/User");
const { releaseCapacity } = require("../services/planLimits");
const { notifyUser } = require("../services/notify");
const { recordAudit } = require("../services/auditService");

// A job may optionally reference a client; that client must belong to the same
// tenant (never link across workspaces).
const assertClientInTenant = async (companyId, clientId) => {
  if (!clientId) return true;
  const client = await Client.findOne({ _id: clientId, companyId }).select("_id").lean();
  return Boolean(client);
};

const createJob = async (req, res) => {
  if (!(await assertClientInTenant(req.user.companyId, req.body.clientId))) {
    return res.status(400).json({ message: "Selected client was not found in this workspace." });
  }
  const job = await Job.create({ ...req.body, companyId: req.user.companyId });
  return res.status(201).json(job);
};

const listJobs = async (req, res) => {
  const page = Math.max(Number(req.query.page) || 1, 1);
  const limit = Math.min(Math.max(Number(req.query.limit) || 20, 1), 100);
  const skip = (page - 1) * limit;

  const filter = { companyId: req.user.companyId };
  // `total` lets dashboards show the real count instead of the size of one page
  // (PERF-P5-003: large-tenant stat cards were capped at the page limit).
  const [jobs, total] = await Promise.all([
    Job.find(filter)
      .populate("assignedTo", "name role")
      .populate("assignedRecruiters", "name")
      .populate("clientId", "name")
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Job.countDocuments(filter)
  ]);
  return res.json({ page, limit, total, data: jobs });
};

/**
 * Jobs the calling user is assigned to as a recruiter. Powers the recruiter's
 * "My assigned jobs" view; also usable by Admin/HR to preview their own queue.
 */
const listMyAssignedJobs = async (req, res) => {
  const jobs = await Job.find({ companyId: req.user.companyId, assignedRecruiters: req.user.userId })
    .populate("clientId", "name")
    .sort({ createdAt: -1 })
    .lean();
  return res.json({ data: jobs });
};

/** Recruiters in the tenant, for the HR Manager's assignment picker. */
const listAssignableRecruiters = async (req, res) => {
  const recruiters = await User.find({ companyId: req.user.companyId, role: "Recruiter", disabledAt: null })
    .select("_id name email")
    .sort({ name: 1 })
    .lean();
  return res.json({ data: recruiters });
};

/**
 * HR Manager (or Admin) assigns recruiters to a job. The full set is sent each
 * time and replaces the previous assignment (reassignable anytime, not locked).
 * Each recruiter must be a Recruiter in this tenant. Newly-added recruiters get
 * an in-app notification; the change is audited.
 */
const assignRecruiters = async (req, res) => {
  const { recruiterIds } = req.body;
  const companyId = req.user.companyId;

  const job = await Job.findOne({ _id: req.params.id, companyId });
  if (!job) return res.status(404).json({ message: "Job not found" });

  const unique = [...new Set(recruiterIds.map(String))];
  if (unique.length) {
    // Every id must be a Recruiter in THIS tenant (never assign across tenants
    // or to a non-recruiter user).
    const valid = await User.find({ _id: { $in: unique }, companyId, role: "Recruiter", disabledAt: null })
      .select("_id")
      .lean();
    if (valid.length !== unique.length) {
      return res.status(400).json({ message: "One or more recruiters were not found in this workspace." });
    }
  }

  const previous = new Set((job.assignedRecruiters || []).map(String));
  const added = unique.filter((id) => !previous.has(id));

  job.assignedRecruiters = unique;
  await job.save();

  // Notify only the newly-added recruiters (best-effort).
  await Promise.all(
    added.map((userId) =>
      notifyUser({
        companyId,
        userId,
        type: "job.assigned",
        title: "You've been assigned to a job",
        body: `You are now sourcing for "${job.title}".`,
        link: "/dashboard/recruiter#assigned-jobs"
      })
    )
  );

  await recordAudit({
    companyId,
    actorUserId: req.user.userId,
    action: "job.recruiters_assigned",
    resourceType: "Job",
    resourceId: job._id,
    metadata: { count: unique.length, added: added.length },
    req
  });

  const populated = await Job.findById(job._id).populate("assignedRecruiters", "name email").lean();
  return res.json(populated);
};

const updateJob = async (req, res) => {
  if (!(await assertClientInTenant(req.user.companyId, req.body.clientId))) {
    return res.status(400).json({ message: "Selected client was not found in this workspace." });
  }
  const job = await Job.findOneAndUpdate(
    { _id: req.params.id, companyId: req.user.companyId },
    req.body,
    { new: true }
  );
  if (!job) return res.status(404).json({ message: "Job not found" });
  return res.json(job);
};

const deleteJob = async (req, res) => {
  const job = await Job.findOne({ _id: req.params.id, companyId: req.user.companyId }).lean();
  if (!job) return res.status(404).json({ message: "Job not found" });

  // Don't orphan candidates/interviews that reference this job (TOS-026).
  // Callers should close the job instead; pass ?force=true to delete anyway
  // (candidates are retained, their jobId is left intact for history).
  const candidateCount = await Candidate.countDocuments({ companyId: req.user.companyId, jobId: job._id });
  const force = String(req.query.force || "").toLowerCase() === "true";
  if (candidateCount > 0 && !force) {
    return res.status(409).json({
      code: "JOB_HAS_REFERENCES",
      message: `This job has ${candidateCount} candidate(s). Close the job instead, or confirm deletion.`,
      candidateCount
    });
  }

  await Job.deleteOne({ _id: job._id, companyId: req.user.companyId });
  await releaseCapacity(req.user.companyId, "jobs", 1);
  return res.json({ message: "Job deleted", candidatesRetained: candidateCount });
};

// --- JD file handling (recruiter convenience) -----------------------------
// Extract text from an uploaded JD file so it can prefill the description at
// creation time (no job exists yet). Reuses the hardened resume extractor,
// which validates the file is a real PDF/DOCX/TXT.
const extractJdText = async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ message: "Attach a JD file in the 'file' field (PDF, DOCX, or TXT)." });
  }
  const { extractResumeText } = require("../services/resumeExtract");
  let text;
  try {
    text = await extractResumeText({
      buffer: req.file.buffer,
      originalName: req.file.originalname,
      mimeType: req.file.mimetype || ""
    });
  } catch (error) {
    return res.status(error.statusCode || 400).json({ message: error.message });
  }
  if (!text || !text.trim()) {
    return res.status(422).json({
      message: "No text could be read from this file (it may be a scanned image). Paste the JD manually."
    });
  }
  return res.json({ text, fileName: req.file.originalname, textChars: text.length });
};

// Store the original JD file attached to a job, so the client's shared file is
// never lost. Validation-by-extraction confirms it's a real supported file.
const attachJdFile = async (req, res) => {
  if (!req.file) return res.status(400).json({ message: "Attach a JD file in the 'file' field." });
  const job = await Job.findOne({ _id: req.params.id, companyId: req.user.companyId }).select("_id").lean();
  if (!job) return res.status(404).json({ message: "Job not found" });

  const { extractResumeText } = require("../services/resumeExtract");
  try {
    await extractResumeText({ buffer: req.file.buffer, originalName: req.file.originalname, mimeType: req.file.mimetype || "" });
  } catch (error) {
    return res.status(error.statusCode || 400).json({ message: error.message });
  }

  const doc = await Document.create({
    companyId: req.user.companyId,
    uploadedBy: req.user.userId,
    jobId: job._id,
    category: "JD",
    fileName: req.file.originalname,
    mimeType: req.file.mimetype || "application/octet-stream",
    size: req.file.size,
    data: req.file.buffer
  });
  return res.status(201).json({ id: doc._id, fileName: doc.fileName, size: doc.size });
};

// Download the JD file attached to a job (most recent first).
const downloadJdFile = async (req, res) => {
  // Not lean: keep `data` as a real Node Buffer so res.send streams raw bytes
  // (a lean Buffer field can surface as a BSON Binary and get JSON-encoded).
  const doc = await Document.findOne({ companyId: req.user.companyId, jobId: req.params.id, category: "JD" })
    .sort({ createdAt: -1 })
    .select("+data");
  if (!doc) return res.status(404).json({ message: "No JD file attached to this job" });
  res.setHeader("Content-Type", doc.mimeType);
  res.setHeader("Content-Disposition", `attachment; filename="${doc.fileName.replace(/"/g, "")}"`);
  return res.send(doc.data);
};

module.exports = {
  createJob,
  listJobs,
  listMyAssignedJobs,
  listAssignableRecruiters,
  assignRecruiters,
  updateJob,
  deleteJob,
  extractJdText,
  attachJdFile,
  downloadJdFile
};
