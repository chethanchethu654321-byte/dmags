const express = require("express");
const { createJob, listJobs, updateJob, deleteJob } = require("../controllers/jobController");
const { auth, requireRoles } = require("../middlewares/auth");
const asyncHandler = require("../middlewares/asyncHandler");

const router = express.Router();

router.use(auth);
router.get("/", requireRoles("Admin", "HR", "Recruiter"), asyncHandler(listJobs));
router.post("/", requireRoles("Admin", "HR", "Recruiter"), asyncHandler(createJob));
router.put("/:id", requireRoles("Admin", "HR", "Recruiter"), asyncHandler(updateJob));
router.delete("/:id", requireRoles("Admin", "HR"), asyncHandler(deleteJob));

module.exports = router;
