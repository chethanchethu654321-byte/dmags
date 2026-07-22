const express = require("express");
const {
  listPublicPlans,
  getBillingState,
  createStripeCheckout,
  createStripePortal,
  createRazorpaySubscription,
  listInvoices,
  downloadInvoicePdf,
  getUsage
} = require("../controllers/billingController");
const { auth, requireRoles } = require("../middlewares/auth");
const asyncHandler = require("../middlewares/asyncHandler");
const requirePermission = require("../middlewares/requirePermission");
const requireVerifiedEmail = require("../middlewares/requireVerifiedEmail");
const { sensitiveOpLimiter } = require("../middlewares/configureSecurity");

const router = express.Router();

router.get("/plans", asyncHandler(listPublicPlans));

router.use(auth);
router.get("/state", requireRoles("Admin"), asyncHandler(getBillingState));
router.get("/usage", requireRoles("Admin"), asyncHandler(getUsage));
router.post(
  "/checkout/stripe",
  requireRoles("Admin"),
  requirePermission("billing.manage"),
  requireVerifiedEmail,
  sensitiveOpLimiter,
  asyncHandler(createStripeCheckout)
);
router.post(
  "/portal/stripe",
  requireRoles("Admin"),
  requirePermission("billing.manage"),
  sensitiveOpLimiter,
  asyncHandler(createStripePortal)
);
router.post(
  "/checkout/razorpay",
  requireRoles("Admin"),
  requirePermission("billing.manage"),
  requireVerifiedEmail,
  sensitiveOpLimiter,
  asyncHandler(createRazorpaySubscription)
);
router.get("/invoices", requireRoles("Admin"), requirePermission("billing.manage"), asyncHandler(listInvoices));
router.get("/invoices/:id/pdf", requireRoles("Admin"), requirePermission("billing.manage"), asyncHandler(downloadInvoicePdf));

module.exports = router;
