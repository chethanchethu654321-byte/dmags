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

const router = express.Router();
router.use(auth);
router.use(requireFeature("payrollAdvanced"));

router.post("/components", requireRoles("Admin", "HR"), asyncHandler(addVariableComponent));
router.post("/bonus", requireRoles("Admin", "HR"), asyncHandler(grantBonus));
router.post("/salary-revision", requireRoles("Admin", "HR"), asyncHandler(reviseSalary));
router.get("/salary-revision/:employeeId", requireRoles("Admin", "HR"), asyncHandler(getSalaryRevisionHistory));

module.exports = router;
