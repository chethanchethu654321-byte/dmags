const express = require("express");
const {
  getPolicy,
  updatePolicy,
  runStatutoryPayroll,
  runStatutoryPayrollAll,
  listPayslips,
  finalizePayslip,
  markPayslipPaid,
  downloadPayslipPdf,
  downloadRegister
} = require("../controllers/statutoryPayrollController");
const { auth, requireRoles } = require("../middlewares/auth");
const asyncHandler = require("../middlewares/asyncHandler");
const validate = require("../middlewares/validate");
const requireFeature = require("../middlewares/requireFeature");
const { statutoryRun, statutoryRunAll, payrollPolicyUpdate } = require("../validation/schemas");

const router = express.Router();
router.use(auth);
// Statutory payroll is an advanced-plan capability.
router.use(requireFeature("payrollAdvanced"));

router.get("/policy", requireRoles("Admin"), asyncHandler(getPolicy));
router.put("/policy", requireRoles("Admin"), validate({ body: payrollPolicyUpdate }), asyncHandler(updatePolicy));

router.post("/run", requireRoles("Admin"), validate({ body: statutoryRun }), asyncHandler(runStatutoryPayroll));
router.post("/run-all", requireRoles("Admin"), validate({ body: statutoryRunAll }), asyncHandler(runStatutoryPayrollAll));
router.get("/payslips", requireRoles("Admin"), asyncHandler(listPayslips));
router.post("/payslips/:id/finalize", requireRoles("Admin"), asyncHandler(finalizePayslip));
router.post("/payslips/:id/pay", requireRoles("Admin"), asyncHandler(markPayslipPaid));
router.get("/payslips/:id/pdf", requireRoles("Admin"), asyncHandler(downloadPayslipPdf));
router.get("/registers/:type", requireRoles("Admin"), asyncHandler(downloadRegister));

module.exports = router;
