const express = require("express");
const { markAttendance, getAttendance } = require("../controllers/attendanceController");
const { auth, requireRoles } = require("../middlewares/auth");
const asyncHandler = require("../middlewares/asyncHandler");

const router = express.Router();

router.use(auth);
router.post("/", requireRoles("Admin", "HR"), asyncHandler(markAttendance));
router.get("/:employeeId", asyncHandler(getAttendance));

module.exports = router;
