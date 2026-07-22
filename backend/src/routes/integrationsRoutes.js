const express = require("express");
const {
  getIntegrationSettings,
  patchIntegrationSettings,
  sendTestEmail,
  sendTestWhatsApp
} = require("../controllers/integrationsController");
const { auth, requireRoles } = require("../middlewares/auth");
const asyncHandler = require("../middlewares/asyncHandler");
const requirePermission = require("../middlewares/requirePermission");
const requireFeature = require("../middlewares/requireFeature");
const { sensitiveOpLimiter } = require("../middlewares/configureSecurity");
const validate = require("../middlewares/validate");
const { integrationsUpdate } = require("../validation/schemas");

const router = express.Router();
router.use(auth);
router.get("/settings", requireRoles("Admin"), asyncHandler(getIntegrationSettings));
router.patch(
  "/settings",
  requireRoles("Admin"),
  requirePermission("integrations.configure"),
  validate({ body: integrationsUpdate }),
  asyncHandler(patchIntegrationSettings)
);
router.post(
  "/email/test",
  requireRoles("Admin"),
  requirePermission("integrations.configure"),
  sensitiveOpLimiter,
  asyncHandler(sendTestEmail)
);
router.post(
  "/whatsapp/test",
  requireRoles("Admin"),
  requirePermission("integrations.configure"),
  requireFeature("integrationsMessaging"),
  sensitiveOpLimiter,
  asyncHandler(sendTestWhatsApp)
);

module.exports = router;
