const Job = require("../models/Job");
const Candidate = require("../models/Candidate");
const { releaseCapacity } = require("../services/planLimits");

const createJob = async (req, res) => {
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
    Job.find(filter).populate("assignedTo", "name role").sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    Job.countDocuments(filter)
  ]);
  return res.json({ page, limit, total, data: jobs });
};

const updateJob = async (req, res) => {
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

module.exports = {
  createJob,
  listJobs,
  updateJob,
  deleteJob
};
