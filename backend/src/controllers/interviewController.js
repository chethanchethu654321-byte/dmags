const Interview = require("../models/Interview");
const Candidate = require("../models/Candidate");
const User = require("../models/User");
const Job = require("../models/Job");
const { hasOverlap } = require("../services/interviewConflicts");
const { parseListPagination } = require("../utils/listPagination");

const scheduleInterview = async (req, res) => {
  const { candidateId, jobId, interviewerId, scheduledAt, mode, meetingLink } = req.body;
  const candidate = await Candidate.findOne({ _id: candidateId, companyId: req.user.companyId }).lean();
  if (!candidate) return res.status(404).json({ message: "Candidate not found" });

  // The interviewer and job must belong to this tenant (TOS-006): otherwise an
  // interview could be assigned to an arbitrary or cross-tenant user/job id.
  const interviewer = await User.findOne({ _id: interviewerId, companyId: req.user.companyId }).select("_id").lean();
  if (!interviewer) return res.status(404).json({ message: "Interviewer not found in this tenant" });
  const job = await Job.findOne({ _id: jobId, companyId: req.user.companyId }).select("_id").lean();
  if (!job) return res.status(404).json({ message: "Job not found in this tenant" });

  const durationMinutes = Math.min(480, Math.max(15, Number(req.body.durationMinutes) || 60));
  const timezone = String(req.body.timezone || "UTC").slice(0, 64);
  const startMs = new Date(scheduledAt).getTime();
  const endMs = startMs + durationMinutes * 60 * 1000;
  if (Number.isNaN(startMs)) {
    return res.status(400).json({ message: "Invalid scheduledAt" });
  }

  const [interviewerBusy, candidateBusy] = await Promise.all([
    Interview.find({
      companyId: req.user.companyId,
      interviewerId,
      status: "Scheduled"
    }).lean(),
    Interview.find({
      companyId: req.user.companyId,
      candidateId,
      status: "Scheduled"
    }).lean()
  ]);

  if (hasOverlap(interviewerBusy, startMs, endMs)) {
    return res.status(409).json({ message: "Interviewer has a conflicting scheduled interview" });
  }
  if (hasOverlap(candidateBusy, startMs, endMs)) {
    return res.status(409).json({ message: "Candidate has a conflicting scheduled interview" });
  }

  const interview = await Interview.create({
    companyId: req.user.companyId,
    candidateId,
    jobId,
    interviewerId,
    scheduledAt,
    durationMinutes,
    timezone,
    mode,
    meetingLink,
    aiQuestions: req.body.aiQuestions || []
  });
  return res.status(201).json(interview);
};

const updateInterviewStatus = async (req, res) => {
  const interview = await Interview.findOneAndUpdate(
    { _id: req.params.id, companyId: req.user.companyId },
    { status: req.body.status, notes: req.body.notes },
    { new: true }
  );
  if (!interview) return res.status(404).json({ message: "Interview not found" });
  return res.json(interview);
};

const listInterviews = async (req, res) => {
  const { role } = req.user;
  const base = { companyId: req.user.companyId };

  if (role === "Employee") {
    base.interviewerId = req.user.userId;
  } else if (role !== "Admin" && role !== "HR" && role !== "Recruiter") {
    return res.status(403).json({ message: "Forbidden" });
  }

  const { page, limit, skip } = parseListPagination(req.query);
  const [data, total] = await Promise.all([
    Interview.find(base)
      .sort({ scheduledAt: 1 })
      .skip(skip)
      .limit(limit)
      .populate("candidateId", "fullName email stage")
      .populate("interviewerId", "name email")
      .lean(),
    Interview.countDocuments(base)
  ]);
  return res.json({ page, limit, total, data });
};

module.exports = {
  scheduleInterview,
  updateInterviewStatus,
  listInterviews
};
