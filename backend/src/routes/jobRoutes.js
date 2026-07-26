const express = require("express");
const multer = require("multer");
const {
  createJob,
  listJobs,
  updateJob,
  deleteJob,
  extractJdText,
  attachJdFile,
  downloadJdFile
} = require("../controllers/jobController");
const { auth, requireRoles } = require("../middlewares/auth");
const asyncHandler = require("../middlewares/asyncHandler");
const enforcePlanLimit = require("../middlewares/enforcePlanLimit");
const validate = require("../middlewares/validate");
const { jobCreate, jobUpdate } = require("../validation/schemas");

const jdUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 1 } });
const recruiting = requireRoles("Admin", "HR", "Recruiter");

const router = express.Router();

router.use(auth);
router.get("/", recruiting, asyncHandler(listJobs));
router.post("/", recruiting, validate({ body: jobCreate }), enforcePlanLimit("jobs"), asyncHandler(createJob));

// JD file handling (recruiter convenience): extract text to prefill a new job's
// description, and store the original file attached to a job so it isn't lost.
router.post("/jd-extract", recruiting, jdUpload.single("file"), asyncHandler(extractJdText));
router.post("/:id/jd-file", recruiting, jdUpload.single("file"), asyncHandler(attachJdFile));
router.get("/:id/jd-file", recruiting, asyncHandler(downloadJdFile));

router.put("/:id", recruiting, validate({ body: jobUpdate }), asyncHandler(updateJob));
router.delete("/:id", requireRoles("Admin", "HR"), asyncHandler(deleteJob));

module.exports = router;
