const express = require("express");
const {
  getCompanyProfile,
  updateCompanyProfile,
  completeOnboarding,
  createUserInTenant,
  adminResetUserPassword
} = require("../controllers/companyController");
const { auth, requireRoles } = require("../middlewares/auth");
const asyncHandler = require("../middlewares/asyncHandler");
const requirePermission = require("../middlewares/requirePermission");
const enforcePlanLimit = require("../middlewares/enforcePlanLimit");
const { exportEntityCsv } = require("../controllers/exportController");
const { sensitiveOpLimiter } = require("../middlewares/configureSecurity");

const router = express.Router();

router.use(auth);
router.get("/profile", asyncHandler(getCompanyProfile));
router.patch("/profile", requireRoles("Admin"), requirePermission("company.settings"), asyncHandler(updateCompanyProfile));
router.post("/onboarding/complete", requireRoles("Admin"), asyncHandler(completeOnboarding));
router.post("/users", requireRoles("Admin"), enforcePlanLimit("users"), asyncHandler(createUserInTenant));
router.post("/users/:userId/reset-password", requireRoles("Admin"), asyncHandler(adminResetUserPassword));
router.get("/export/:entity", requireRoles("Admin"), sensitiveOpLimiter, asyncHandler(exportEntityCsv));

module.exports = router;
