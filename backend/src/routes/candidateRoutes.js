const express = require("express");
const multer = require("multer");
const {
  createCandidate,
  listCandidates,
  getCandidateProfile,
  bulkUploadCandidates,
  parseResumeFiles
} = require("../controllers/candidateController");
const { auth, requireRoles } = require("../middlewares/auth");
const asyncHandler = require("../middlewares/asyncHandler");
const enforcePlanLimit = require("../middlewares/enforcePlanLimit");
const validate = require("../middlewares/validate");
const { aiLimiter } = require("../middlewares/configureSecurity");
const { candidateCreate, candidateBulk } = require("../validation/schemas");

// Resume batch: up to 20 files, 5 MB each, parsed in memory.
const resumeUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 20 }
});

const router = express.Router();

router.use(auth);
router.get("/", asyncHandler(listCandidates));
router.get("/:id", requireRoles("Admin", "HR", "Recruiter"), asyncHandler(getCandidateProfile));
router.post(
  "/",
  requireRoles("Admin", "HR", "Recruiter"),
  validate({ body: candidateCreate }),
  enforcePlanLimit("candidates"),
  asyncHandler(createCandidate)
);
router.post(
  "/bulk-upload",
  requireRoles("Admin", "HR", "Recruiter"),
  validate({ body: candidateBulk }),
  enforcePlanLimit("candidates", (req) => (Array.isArray(req.body.candidates) ? req.body.candidates.length : 1)),
  asyncHandler(bulkUploadCandidates)
);
// Parse resume files into drafts for review (no DB write, no seat consumed).
router.post(
  "/parse-resumes",
  requireRoles("Admin", "HR", "Recruiter"),
  aiLimiter,
  resumeUpload.array("files", 20),
  asyncHandler(parseResumeFiles)
);

module.exports = router;
