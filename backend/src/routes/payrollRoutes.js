const express = require("express");
const { runPayroll, markPayrollPaid, listPayrolls } = require("../controllers/payrollController");
const { auth, requireRoles } = require("../middlewares/auth");
const asyncHandler = require("../middlewares/asyncHandler");

const router = express.Router();

router.use(auth);
router.get("/", asyncHandler(listPayrolls));
router.post("/", requireRoles("Admin", "HR"), asyncHandler(runPayroll));
router.put("/:id/paid", requireRoles("Admin", "HR"), asyncHandler(markPayrollPaid));

module.exports = router;
