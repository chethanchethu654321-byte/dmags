const Candidate = require("../models/Candidate");
const Job = require("../models/Job");
const aiProvider = require("../services/aiProvider");

const parseResumeController = async (req, res) => {
  const parsed = await aiProvider.parseResume({ rawText: req.body.rawText || "" });
  return res.json(parsed);
};

/**
 * Multipart variant: accepts a PDF/DOCX/TXT file, extracts its text, and runs
 * the same resume parser. Returns the extracted rawText so the client can
 * reuse it with other AI endpoints (e.g. resume-match-job).
 */
const parseResumeFileController = async (req, res) => {
  const { extractResumeText } = require("../services/resumeExtract");
  if (!req.file) {
    return res.status(400).json({ message: "Attach a resume file in the 'file' field (PDF, DOCX, or TXT)" });
  }
  let rawText;
  try {
    rawText = await extractResumeText({
      buffer: req.file.buffer,
      originalName: req.file.originalname,
      mimeType: req.file.mimetype || ""
    });
  } catch (error) {
    return res.status(error.statusCode || 400).json({ message: error.message });
  }
  if (!rawText) {
    return res.status(422).json({
      message: "No text could be extracted from this file (it may be a scanned image). Paste the resume text manually."
    });
  }
  const parsed = await aiProvider.parseResume({ rawText });
  return res.json({ parsed, rawText, fileName: req.file.originalname, textChars: rawText.length });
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
  parseResumeFileController,
  advancedScoreCandidate,
  interviewQuestionGenerator,
  jdGenerator,
  scoreResumeAgainstJob
};
