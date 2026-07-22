const express = require("express");
const multer = require("multer");
const {
  parseResumeController,
  parseResumeFileController,
  advancedScoreCandidate,
  interviewQuestionGenerator,
  jdGenerator,
  scoreResumeAgainstJob
} = require("../controllers/aiController");
const { auth, requireRoles } = require("../middlewares/auth");
const asyncHandler = require("../middlewares/asyncHandler");
const requireFeature = require("../middlewares/requireFeature");
const { aiLimiter } = require("../middlewares/configureSecurity");

// Resumes parse in memory; 5 MB covers virtually every real resume file.
const resumeUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 }
});

const router = express.Router();
router.use(auth);
router.use(aiLimiter);
router.use(requireFeature("ai"));

router.post("/resume-parse", requireRoles("Admin", "HR", "Recruiter"), asyncHandler(parseResumeController));
router.post(
  "/resume-parse-file",
  requireRoles("Admin", "HR", "Recruiter"),
  resumeUpload.single("file"),
  asyncHandler(parseResumeFileController)
);
router.post("/candidate-score/:id", requireRoles("Admin", "HR", "Recruiter"), asyncHandler(advancedScoreCandidate));
router.post("/interview-questions", requireRoles("Admin", "HR", "Recruiter"), asyncHandler(interviewQuestionGenerator));
router.post("/jd-generate", requireRoles("Admin", "HR", "Recruiter"), asyncHandler(jdGenerator));
router.post("/resume-match-job", requireRoles("Admin", "HR", "Recruiter"), asyncHandler(scoreResumeAgainstJob));

module.exports = router;
