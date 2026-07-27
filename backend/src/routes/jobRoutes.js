const express = require("express");
const multer = require("multer");
const {
  createJob,
  listJobs,
  listMyAssignedJobs,
  listAssignableRecruiters,
  assignRecruiters,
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
const { jobCreate, jobUpdate, jobAssignRecruiters } = require("../validation/schemas");

const jdUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 1 } });
// Recruiters view jobs and JDs to source candidates, but only the HR Manager
// (and Admin as super-user override) create/edit jobs. Job authoring is not a
// recruiter action under the role model.
const viewJobs = requireRoles("Admin", "HR", "Recruiter");
const manageJobs = requireRoles("Admin", "HR");

const router = express.Router();

router.use(auth);
router.get("/", viewJobs, asyncHandler(listJobs));
// Recruiter's own assigned-jobs queue. Declared before "/:id/..." routes; it is
// a distinct top-level path so there is no shadowing, but keep it grouped here.
router.get("/mine", viewJobs, asyncHandler(listMyAssignedJobs));
router.post("/", manageJobs, validate({ body: jobCreate }), enforcePlanLimit("jobs"), asyncHandler(createJob));

// HR Manager assigns/reassigns recruiters to a job (Admin override). Recruiters
// cannot assign themselves.
router.get("/assignable-recruiters", manageJobs, asyncHandler(listAssignableRecruiters));
router.put("/:id/recruiters", manageJobs, validate({ body: jobAssignRecruiters }), asyncHandler(assignRecruiters));

// JD file handling: extract text to prefill a new job's description and store the
// original file — both part of authoring a job (HR Manager / Admin). Recruiters
// may still download a job's JD to source against it.
router.post("/jd-extract", manageJobs, jdUpload.single("file"), asyncHandler(extractJdText));
router.post("/:id/jd-file", manageJobs, jdUpload.single("file"), asyncHandler(attachJdFile));
router.get("/:id/jd-file", viewJobs, asyncHandler(downloadJdFile));

router.put("/:id", manageJobs, validate({ body: jobUpdate }), asyncHandler(updateJob));
router.delete("/:id", manageJobs, asyncHandler(deleteJob));

module.exports = router;
