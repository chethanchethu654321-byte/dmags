const express = require("express");
const { runPayroll, markPayrollPaid, listPayrolls } = require("../controllers/payrollController");
const { auth, requireRoles } = require("../middlewares/auth");
const asyncHandler = require("../middlewares/asyncHandler");
const validate = require("../middlewares/validate");
const { payrollRun } = require("../validation/schemas");

const router = express.Router();

router.use(auth);
router.get("/", asyncHandler(listPayrolls));
router.post("/", requireRoles("Admin", "HR"), validate({ body: payrollRun }), asyncHandler(runPayroll));
router.put("/:id/paid", requireRoles("Admin", "HR"), asyncHandler(markPayrollPaid));

module.exports = router;
