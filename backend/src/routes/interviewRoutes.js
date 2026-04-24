const express = require("express");
const { scheduleInterview, updateInterviewStatus, listInterviews } = require("../controllers/interviewController");
const { auth, requireRoles } = require("../middlewares/auth");
const asyncHandler = require("../middlewares/asyncHandler");

const router = express.Router();
router.use(auth);

router.get("/", asyncHandler(listInterviews));
router.post("/", requireRoles("Admin", "HR", "Recruiter"), asyncHandler(scheduleInterview));
router.put("/:id/status", requireRoles("Admin", "HR", "Recruiter"), asyncHandler(updateInterviewStatus));

module.exports = router;
