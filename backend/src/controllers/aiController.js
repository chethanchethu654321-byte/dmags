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
  const out = await aiProvider.generateInterviewQuestions(req.body);
  if (Array.isArray(out)) {
    return res.json({ questions: out });
  }
  return res.json(out);
};

const jdGenerator = async (req, res) => {
  const jd = await aiProvider.generateJD(req.body);
  return res.json({ jd });
};

const scoreResumeAgainstJob = async (req, res) => {
  const { jobId, rawText, experienceYears } = req.body || {};
  if (!jobId || rawText == null || !String(rawText).trim()) {
    return res.status(400).json({ message: "jobId and rawText are required" });
  }
  const job = await Job.findOne({ _id: jobId, companyId: req.user.companyId }).lean();
  if (!job) return res.status(404).json({ message: "Job not found" });

  const parsed = await aiProvider.parseResume({ rawText: String(rawText) });
  const candidateLike = {
    fullName: parsed.fullName,
    email: parsed.email,
    phone: parsed.phone,
    skills: parsed.skills,
    experienceYears: experienceYears != null && experienceYears !== "" ? Number(experienceYears) : undefined
  };
  const { score, rationale } = await aiProvider.scoreCandidateAdvanced({
    candidate: candidateLike,
    jd: job.description || ""
  });

  return res.json({
    score,
    rationale,
    parsed: {
      fullName: parsed.fullName,
      email: parsed.email,
      skills: parsed.skills || [],
      summary: parsed.summary
    }
  });
};

module.exports = {
  parseResumeController,
  advancedScoreCandidate,
  interviewQuestionGenerator,
  jdGenerator,
  scoreResumeAgainstJob
};
