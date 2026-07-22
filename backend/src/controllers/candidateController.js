const Candidate = require("../models/Candidate");
const Job = require("../models/Job");
const { calculateCandidateScore } = require("../services/aiScoring");
const { releaseCapacity } = require("../services/planLimits");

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

    const candidate = await Candidate.create(payload);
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

const bulkUploadCandidates = async (req, res) => {
  const rows = Array.isArray(req.body.candidates) ? req.body.candidates : [];
  if (!rows.length) return res.status(400).json({ message: "candidates array is required" });

  const result = { created: 0, skipped: 0, errors: [] };
  for (const row of rows) {
    try {
      const job = await Job.findOne({ _id: row.jobId, companyId: req.user.companyId }).lean();
      if (!job) {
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

module.exports = {
  createCandidate,
  listCandidates,
  bulkUploadCandidates
};
