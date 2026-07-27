const Candidate = require("../models/Candidate");
const Job = require("../models/Job");
const PipelineEntry = require("../models/PipelineEntry");
const Interview = require("../models/Interview");
const OfferLetter = require("../models/OfferLetter");
const { calculateCandidateScore } = require("../services/aiScoring");
const { releaseCapacity } = require("../services/planLimits");
const { extractResumeText } = require("../services/resumeExtract");
const aiEngine = require("../services/aiEngine");
const { dispatchEvent } = require("../services/webhookDispatch");

const createCandidate = async (req, res) => {
  try {
    const job = await Job.findOne({ _id: req.body.jobId, companyId: req.user.companyId }).lean();
    if (!job) {
      return res.status(404).json({ message: "Job not found in this tenant" });
    }

    const email = String(req.body.email || "").toLowerCase().trim();
    const phone = String(req.body.phone || "").trim();
    const duplicateQuery = {
      companyId: req.user.companyId,
      $or: [{ jobId: req.body.jobId, email }]
    };
    if (phone) duplicateQuery.$or.push({ phone });

    const existing = await Candidate.findOne(duplicateQuery).select("_id").lean();
    if (existing) {
      return res.status(409).json({ message: "Potential duplicate candidate detected in tenant" });
    }

    const payload = {
      ...req.body,
      email,
      phone,
      companyId: req.user.companyId
    };
    payload.aiScore = calculateCandidateScore(payload);
    // Attribute the sourcing recruiter server-side (never from the client body),
    // so per-recruiter analytics reflect who actually added the candidate.
    payload.sourcedBy = req.user.userId;

    const candidate = await Candidate.create(payload);
    void dispatchEvent({
      companyId: req.user.companyId,
      event: "candidate.created",
      data: { id: String(candidate._id), fullName: candidate.fullName, email: candidate.email, stage: candidate.stage }
    });
    return res.status(201).json(candidate);
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ message: "Duplicate candidate for this job in this tenant" });
    }
    return res.status(500).json({ message: error.message });
  }
};

const listCandidates = async (req, res) => {
  if (req.user.role === "Employee") {
    return res.status(403).json({ message: "Forbidden" });
  }
  if (req.user.role !== "Admin" && req.user.role !== "HR" && req.user.role !== "Recruiter") {
    return res.status(403).json({ message: "Forbidden" });
  }

  const page = Math.max(Number(req.query.page) || 1, 1);
  const limit = Math.min(Math.max(Number(req.query.limit) || 20, 1), 100);
  const skip = (page - 1) * limit;

  const candidates = await Candidate.find({ companyId: req.user.companyId })
    .populate("jobId", "title status")
    .sort({ createdAt: -1 })
    .skip(skip)
    .limit(limit)
    .lean();
  return res.json({ page, limit, data: candidates });
};

/**
 * Candidate profile aggregate: the candidate plus its full timeline (stage
 * history, interviews, offers) in one tenant-scoped call for the profile page.
 */
const getCandidateProfile = async (req, res) => {
  const companyId = req.user.companyId;
  const candidate = await Candidate.findOne({ _id: req.params.id, companyId })
    .populate("jobId", "title status department")
    .populate("sourcedBy", "name email")
    .lean();
  if (!candidate) return res.status(404).json({ message: "Candidate not found" });

  const [timeline, interviews, offers] = await Promise.all([
    PipelineEntry.find({ companyId, candidateId: candidate._id }).sort({ createdAt: -1 }).lean(),
    Interview.find({ companyId, candidateId: candidate._id })
      .sort({ scheduledAt: -1 })
      .populate("interviewerId", "name email")
      .lean(),
    OfferLetter.find({ companyId, candidateId: candidate._id }).sort({ createdAt: -1 }).lean()
  ]);

  return res.json({ candidate, timeline, interviews, offers });
};

const bulkUploadCandidates = async (req, res) => {
  const rows = Array.isArray(req.body.candidates) ? req.body.candidates : [];
  if (!rows.length) return res.status(400).json({ message: "candidates array is required" });

  const result = { created: 0, skipped: 0, errors: [] };
  // Resolve every referenced job in ONE tenant-scoped query instead of a
  // Job.findOne per row (rows usually share a handful of jobs) — PERF-P5-002.
  const jobIds = [...new Set(rows.map((r) => String(r.jobId || "")).filter(Boolean))];
  const ownedJobs = await Job.find({ _id: { $in: jobIds }, companyId: req.user.companyId }).select("_id").lean();
  const ownedJobSet = new Set(ownedJobs.map((j) => String(j._id)));

  for (const row of rows) {
    try {
      if (!row.jobId || !ownedJobSet.has(String(row.jobId))) {
        result.skipped += 1;
        result.errors.push({ row, reason: "Job not found in tenant" });
        continue;
      }
      const email = String(row.email || "").toLowerCase().trim();
      const phone = String(row.phone || "").trim();
      const duplicate = await Candidate.findOne({
        companyId: req.user.companyId,
        $or: [{ jobId: row.jobId, email }, ...(phone ? [{ phone }] : [])]
      })
        .select("_id")
        .lean();
      if (duplicate) {
        result.skipped += 1;
        continue;
      }
      const payload = { ...row, email, phone, companyId: req.user.companyId };
      payload.aiScore = calculateCandidateScore(payload);
      payload.sourcedBy = req.user.userId; // attribute the sourcing recruiter (server-side)
      await Candidate.create(payload);
      result.created += 1;
    } catch (error) {
      result.skipped += 1;
      result.errors.push({ row, reason: error.message });
    }
  }
  // Release capacity reserved for rows that were skipped (duplicates/errors),
  // so the atomic counter stays aligned with records actually created.
  if (req.planReservation && req.planReservation.enforced) {
    const unused = req.planReservation.amount - result.created;
    if (unused > 0) await releaseCapacity(req.user.companyId, "candidates", unused);
  }
  return res.json(result);
};

/**
 * Parses multiple uploaded resume files into candidate drafts WITHOUT writing
 * to the DB (Observation B, step 1). The recruiter reviews/edits the drafts,
 * then confirms via POST /api/candidates/bulk-upload. Uses the local
 * deterministic parser so it works on every plan with no external API cost.
 */
const parseResumeFiles = async (req, res) => {
  const files = Array.isArray(req.files) ? req.files : [];
  if (!files.length) {
    return res.status(400).json({ message: "Attach one or more resume files in the 'files' field (PDF, DOCX, TXT)" });
  }

  const drafts = [];
  for (const file of files) {
    try {
      const rawText = await extractResumeText({
        buffer: file.buffer,
        originalName: file.originalname,
        mimeType: file.mimetype || ""
      });
      if (!rawText) {
        drafts.push({ fileName: file.originalname, error: "No text could be extracted (possibly a scanned image)." });
        continue;
      }
      const parsed = aiEngine.parseResume({ rawText });
      drafts.push({
        fileName: file.originalname,
        draft: {
          fullName: parsed.fullName || "",
          email: parsed.email || "",
          phone: parsed.phone || "",
          skills: parsed.skills || [],
          summary: parsed.summary || ""
        }
      });
    } catch (error) {
      drafts.push({ fileName: file.originalname, error: error.message || "Could not read this file." });
    }
  }

  const parsedCount = drafts.filter((d) => d.draft).length;
  return res.json({ total: files.length, parsed: parsedCount, drafts });
};

module.exports = {
  createCandidate,
  listCandidates,
  getCandidateProfile,
  bulkUploadCandidates,
  parseResumeFiles
};
