const express = require("express");
const { createCandidate, listCandidates, bulkUploadCandidates } = require("../controllers/candidateController");
const { auth, requireRoles } = require("../middlewares/auth");
const asyncHandler = require("../middlewares/asyncHandler");

const router = express.Router();

router.use(auth);
router.get("/", asyncHandler(listCandidates));
router.post("/", requireRoles("Admin", "HR", "Recruiter"), asyncHandler(createCandidate));
router.post("/bulk-upload", requireRoles("Admin", "HR", "Recruiter"), asyncHandler(bulkUploadCandidates));

module.exports = router;
