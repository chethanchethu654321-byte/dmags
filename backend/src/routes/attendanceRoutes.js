const express = require("express");
const { markAttendance, bulkMarkAttendance, getAttendance } = require("../controllers/attendanceController");
const { auth, requireRoles } = require("../middlewares/auth");
const asyncHandler = require("../middlewares/asyncHandler");
const validate = require("../middlewares/validate");
const { attendanceMark, attendanceBulkMark } = require("../validation/schemas");

const router = express.Router();

router.use(auth);
router.post("/", requireRoles("Admin"), validate({ body: attendanceMark }), asyncHandler(markAttendance));
router.post(
  "/bulk",
  requireRoles("Admin"),
  validate({ body: attendanceBulkMark }),
  asyncHandler(bulkMarkAttendance)
);
router.get("/:employeeId", asyncHandler(getAttendance));

module.exports = router;
