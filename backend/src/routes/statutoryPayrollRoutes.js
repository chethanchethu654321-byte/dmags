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

router.get("/policy", requireRoles("Admin", "HR"), asyncHandler(getPolicy));
router.put("/policy", requireRoles("Admin"), validate({ body: payrollPolicyUpdate }), asyncHandler(updatePolicy));

router.post("/run", requireRoles("Admin", "HR"), validate({ body: statutoryRun }), asyncHandler(runStatutoryPayroll));
router.post("/run-all", requireRoles("Admin", "HR"), validate({ body: statutoryRunAll }), asyncHandler(runStatutoryPayrollAll));
router.get("/payslips", requireRoles("Admin", "HR"), asyncHandler(listPayslips));
router.post("/payslips/:id/finalize", requireRoles("Admin", "HR"), asyncHandler(finalizePayslip));
router.post("/payslips/:id/pay", requireRoles("Admin", "HR"), asyncHandler(markPayslipPaid));
router.get("/payslips/:id/pdf", requireRoles("Admin", "HR"), asyncHandler(downloadPayslipPdf));
router.get("/registers/:type", requireRoles("Admin", "HR"), asyncHandler(downloadRegister));

module.exports = router;
