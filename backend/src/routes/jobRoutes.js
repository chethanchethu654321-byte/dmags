const express = require("express");
const { createJob, listJobs, updateJob, deleteJob } = require("../controllers/jobController");
const { auth, requireRoles } = require("../middlewares/auth");
const asyncHandler = require("../middlewares/asyncHandler");
const enforcePlanLimit = require("../middlewares/enforcePlanLimit");
const validate = require("../middlewares/validate");
const { jobCreate, jobUpdate } = require("../validation/schemas");

const router = express.Router();

router.use(auth);
router.get("/", requireRoles("Admin", "HR", "Recruiter"), asyncHandler(listJobs));
router.post(
  "/",
  requireRoles("Admin", "HR", "Recruiter"),
  validate({ body: jobCreate }),
  enforcePlanLimit("jobs"),
  asyncHandler(createJob)
);
router.put("/:id", requireRoles("Admin", "HR", "Recruiter"), validate({ body: jobUpdate }), asyncHandler(updateJob));
router.delete("/:id", requireRoles("Admin", "HR"), asyncHandler(deleteJob));

module.exports = router;
