const express = require("express");
const {
  parseResumeController,
  advancedScoreCandidate,
  interviewQuestionGenerator,
  jdGenerator
} = require("../controllers/aiController");
const { auth, requireRoles } = require("../middlewares/auth");
const asyncHandler = require("../middlewares/asyncHandler");
const requireFeature = require("../middlewares/requireFeature");

const router = express.Router();
router.use(auth);
router.use(requireFeature("ai"));

router.post("/resume-parse", requireRoles("Admin", "HR", "Recruiter"), asyncHandler(parseResumeController));
router.post("/candidate-score/:id", requireRoles("Admin", "HR", "Recruiter"), asyncHandler(advancedScoreCandidate));
router.post("/interview-questions", requireRoles("Admin", "HR", "Recruiter"), asyncHandler(interviewQuestionGenerator));
router.post("/jd-generate", requireRoles("Admin", "HR", "Recruiter"), asyncHandler(jdGenerator));

module.exports = router;
