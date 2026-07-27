const express = require("express");
const {
  addVariableComponent,
  grantBonus,
  reviseSalary,
  getSalaryRevisionHistory
} = require("../controllers/payrollAdvancedController");
const { auth, requireRoles } = require("../middlewares/auth");
const asyncHandler = require("../middlewares/asyncHandler");
const requireFeature = require("../middlewares/requireFeature");
const validate = require("../middlewares/validate");
const { payrollComponentCreate, bonusGrant, salaryRevisionCreate } = require("../validation/schemas");

const router = express.Router();
router.use(auth);
router.use(requireFeature("payrollAdvanced"));

router.post("/components", requireRoles("Admin"), validate({ body: payrollComponentCreate }), asyncHandler(addVariableComponent));
router.post("/bonus", requireRoles("Admin"), validate({ body: bonusGrant }), asyncHandler(grantBonus));
router.post("/salary-revision", requireRoles("Admin"), validate({ body: salaryRevisionCreate }), asyncHandler(reviseSalary));
router.get("/salary-revision/:employeeId", requireRoles("Admin"), asyncHandler(getSalaryRevisionHistory));

module.exports = router;
