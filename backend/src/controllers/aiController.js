const Candidate = require("../models/Candidate");
const Job = require("../models/Job");
const aiProvider = require("../services/aiProvider");

const parseResumeController = async (req, res) => {
  const parsed = await aiProvider.parseResume({ rawText: req.body.rawText || "" });
  return res.json(parsed);
};

const advancedScoreCandidate = async (req, res) => {
  const candidate = await Candidate.findOne({ _id: req.params.id, companyId: req.user.companyId }).lean();
  if (!candidate) return res.status(404).json({ message: "Candidate not found" });
  const job = await Job.findOne({ _id: candidate.jobId, companyId: req.user.companyId }).lean();
  const { score, rationale } = await aiProvider.scoreCandidateAdvanced({ candidate, jd: job?.description || "" });
  await Candidate.updateOne({ _id: candidate._id, companyId: req.user.companyId }, { aiScore: score });
  return res.json({ candidateId: candidate._id, score, rationale });
};

const interviewQuestionGenerator = async (req, res) => {
  const questions = await aiProvider.generateInterviewQuestions(req.body);
  return res.json({ questions });
};

const jdGenerator = async (req, res) => {
  const jd = await aiProvider.generateJD(req.body);
  return res.json({ jd });
};

module.exports = {
  parseResumeController,
  advancedScoreCandidate,
  interviewQuestionGenerator,
  jdGenerator
};
