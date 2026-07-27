const express = require("express");
const { applyLeave, updateLeaveStatus, listLeaves } = require("../controllers/leaveController");
const { auth, requireRoles } = require("../middlewares/auth");
const asyncHandler = require("../middlewares/asyncHandler");
const validate = require("../middlewares/validate");
const { leaveCreate, leaveStatusUpdate } = require("../validation/schemas");

const router = express.Router();

router.use(auth);
router.get("/", asyncHandler(listLeaves));
router.post("/", requireRoles("Employee", "Recruiter", "Admin", "HR"), validate({ body: leaveCreate }), asyncHandler(applyLeave));
router.put("/:id/status", requireRoles("Admin", "HR"), validate({ body: leaveStatusUpdate }), asyncHandler(updateLeaveStatus));

module.exports = router;
