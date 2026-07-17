const express = require("express");
const {
  registerCompanyAdmin,
  login,
  refresh,
  logout,
  forgotPassword,
  resetPassword,
  verifyEmail,
  resendVerification
} = require("../controllers/authController");
const asyncHandler = require("../middlewares/asyncHandler");
const { auth } = require("../middlewares/auth");
const { authIpLimiter } = require("../middlewares/configureSecurity");

const router = express.Router();

router.post("/register-company-admin", authIpLimiter, asyncHandler(registerCompanyAdmin));
router.post("/login", authIpLimiter, asyncHandler(login));
router.post("/refresh", authIpLimiter, asyncHandler(refresh));
router.post("/logout", asyncHandler(logout));
router.post("/forgot-password", authIpLimiter, asyncHandler(forgotPassword));
router.post("/reset-password", authIpLimiter, asyncHandler(resetPassword));
router.post("/verify-email", authIpLimiter, asyncHandler(verifyEmail));
router.post("/resend-verification", authIpLimiter, auth, asyncHandler(resendVerification));

module.exports = router;
