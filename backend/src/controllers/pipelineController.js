const Candidate = require("../models/Candidate");
const PipelineEntry = require("../models/PipelineEntry");
const { isAllowedTransition } = require("../services/pipelineTransitions");

const KANBAN_STAGES = ["Applied", "Screening", "Interview", "Offer", "Hired", "Rejected"];

const moveCandidateStage = async (req, res) => {
  const { candidateId, toStage, note } = req.body;
  const candidate = await Candidate.findOne({ _id: candidateId, companyId: req.user.companyId });
  if (!candidate) return res.status(404).json({ message: "Candidate not found" });

  const fromStage = candidate.stage;
  if (fromStage === toStage) {
    return res.status(400).json({ message: "Candidate is already in this stage" });
  }
  if (!isAllowedTransition(fromStage, toStage)) {
    return res.status(400).json({
      message: `Invalid pipeline transition from ${fromStage} to ${toStage}`,
      fromStage,
      toStage
    });
  }

  candidate.stage = toStage;
  await candidate.save();

  const log = await PipelineEntry.create({
    companyId: req.user.companyId,
    candidateId,
    fromStage,
    toStage,
    note,
    movedBy: req.user.userId
  });

  return res.json({ candidate, log });
};

const getPipelineLogs = async (req, res) => {
  if (req.user.role === "Employee") {
    return res.status(403).json({ message: "Forbidden" });
  }
  if (req.user.role !== "Admin" && req.user.role !== "HR" && req.user.role !== "Recruiter") {
    return res.status(403).json({ message: "Forbidden" });
  }

  const logs = await PipelineEntry.find({ companyId: req.user.companyId, candidateId: req.params.candidateId }).sort({
    createdAt: -1
  });
  return res.json(logs);
};

const getKanbanView = async (req, res) => {
  if (req.user.role === "Employee") {
    return res.status(403).json({ message: "Forbidden" });
  }
  if (req.user.role !== "Admin" && req.user.role !== "HR" && req.user.role !== "Recruiter") {
    return res.status(403).json({ message: "Forbidden" });
  }

  const jobFilter = req.query.jobId ? { jobId: String(req.query.jobId) } : {};
  const baseMatch = { companyId: req.user.companyId, ...jobFilter };

  const limitPerStage = Math.min(Math.max(Number(req.query.limitPerStage) || 100, 1), 200);
  const pagePerStage = Math.max(Number(req.query.pagePerStage) || 1, 1);
  const skip = (pagePerStage - 1) * limitPerStage;

  const board = await Promise.all(
    KANBAN_STAGES.map(async (stage) => {
      const filter = { ...baseMatch, stage };
      const [items, totalCount] = await Promise.all([
        Candidate.find(filter)
          .select("fullName email stage jobId aiScore")
          .sort({ updatedAt: -1 })
          .skip(skip)
          .limit(limitPerStage)
          .lean(),
        Candidate.countDocuments(filter)
      ]);
      return { stage, items, totalCount };
    })
  );

  return res.json(board);
};

module.exports = {
  moveCandidateStage,
  getPipelineLogs,
  getKanbanView
};
