const express = require("express");
const {
  getCompanyProfile,
  updateCompanyProfile,
  completeOnboarding,
  createUserInTenant,
  listCompanyUsers,
  adminResetUserPassword
} = require("../controllers/companyController");
const { auth, requireRoles } = require("../middlewares/auth");
const asyncHandler = require("../middlewares/asyncHandler");
const requirePermission = require("../middlewares/requirePermission");
const enforcePlanLimit = require("../middlewares/enforcePlanLimit");
const { exportEntityCsv } = require("../controllers/exportController");
const { exportUserData, eraseUserData } = require("../controllers/dataSubjectController");
const { sensitiveOpLimiter } = require("../middlewares/configureSecurity");
const validate = require("../middlewares/validate");
const requireVerifiedEmail = require("../middlewares/requireVerifiedEmail");
const { companyUserCreate, companyProfileUpdate, adminResetPassword } = require("../validation/schemas");

const router = express.Router();

router.use(auth);
router.get("/profile", asyncHandler(getCompanyProfile));
router.patch(
  "/profile",
  requireRoles("Admin"),
  requirePermission("company.settings"),
  validate({ body: companyProfileUpdate }),
  asyncHandler(updateCompanyProfile)
);
router.post("/onboarding/complete", requireRoles("Admin"), asyncHandler(completeOnboarding));
router.get("/users", requireRoles("Admin"), asyncHandler(listCompanyUsers));
router.post(
  "/users",
  requireRoles("Admin"),
  requireVerifiedEmail,
  validate({ body: companyUserCreate }),
  enforcePlanLimit("users"),
  asyncHandler(createUserInTenant)
);
router.post(
  "/users/:userId/reset-password",
  requireRoles("Admin"),
  validate({ body: adminResetPassword }),
  asyncHandler(adminResetUserPassword)
);
router.get("/export/:entity", requireRoles("Admin"), requireVerifiedEmail, sensitiveOpLimiter, asyncHandler(exportEntityCsv));

// Data-subject requests (GDPR/DPDP) — Admin only.
router.get("/data-subject/:userId/export", requireRoles("Admin"), sensitiveOpLimiter, asyncHandler(exportUserData));
router.post("/data-subject/:userId/erase", requireRoles("Admin"), sensitiveOpLimiter, asyncHandler(eraseUserData));

module.exports = router;
