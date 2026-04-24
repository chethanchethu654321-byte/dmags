const express = require("express");
const { applyLeave, updateLeaveStatus, listLeaves } = require("../controllers/leaveController");
const { auth, requireRoles } = require("../middlewares/auth");
const asyncHandler = require("../middlewares/asyncHandler");

const router = express.Router();

router.use(auth);
router.get("/", asyncHandler(listLeaves));
router.post("/", requireRoles("Employee", "Admin", "HR"), asyncHandler(applyLeave));
router.put("/:id/status", requireRoles("Admin", "HR"), asyncHandler(updateLeaveStatus));

module.exports = router;
