const express = require("express");
const { registerCompanyAdmin, login } = require("../controllers/authController");
const asyncHandler = require("../middlewares/asyncHandler");
const { authIpLimiter } = require("../middlewares/configureSecurity");

const router = express.Router();

router.post("/register-company-admin", authIpLimiter, asyncHandler(registerCompanyAdmin));
router.post("/login", authIpLimiter, asyncHandler(login));

module.exports = router;
