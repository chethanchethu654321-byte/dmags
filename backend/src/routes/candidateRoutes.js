const express = require("express");
const { createCandidate, listCandidates, bulkUploadCandidates } = require("../controllers/candidateController");
const { auth, requireRoles } = require("../middlewares/auth");
const asyncHandler = require("../middlewares/asyncHandler");
const enforcePlanLimit = require("../middlewares/enforcePlanLimit");
const validate = require("../middlewares/validate");
const { candidateCreate, candidateBulk } = require("../validation/schemas");

const router = express.Router();

router.use(auth);
router.get("/", asyncHandler(listCandidates));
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

module.exports = router;
