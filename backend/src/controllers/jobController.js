const Job = require("../models/Job");

const createJob = async (req, res) => {
  const job = await Job.create({ ...req.body, companyId: req.user.companyId });
  return res.status(201).json(job);
};

const listJobs = async (req, res) => {
  const page = Math.max(Number(req.query.page) || 1, 1);
  const limit = Math.min(Math.max(Number(req.query.limit) || 20, 1), 100);
  const skip = (page - 1) * limit;

  const jobs = await Job.find({ companyId: req.user.companyId })
    .populate("assignedTo", "name role")
    .sort({ createdAt: -1 })
    .skip(skip)
    .limit(limit)
    .lean();
  return res.json({ page, limit, data: jobs });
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
  const job = await Job.findOneAndDelete({ _id: req.params.id, companyId: req.user.companyId });
  if (!job) return res.status(404).json({ message: "Job not found" });
  return res.json({ message: "Job deleted" });
};

module.exports = {
  createJob,
  listJobs,
  updateJob,
  deleteJob
};
