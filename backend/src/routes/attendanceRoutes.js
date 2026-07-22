const express = require("express");
const { markAttendance, getAttendance } = require("../controllers/attendanceController");
const { auth, requireRoles } = require("../middlewares/auth");
const asyncHandler = require("../middlewares/asyncHandler");
const validate = require("../middlewares/validate");
const { attendanceMark } = require("../validation/schemas");

const router = express.Router();

router.use(auth);
router.post("/", requireRoles("Admin", "HR"), validate({ body: attendanceMark }), asyncHandler(markAttendance));
router.get("/:employeeId", asyncHandler(getAttendance));

module.exports = router;
