const express = require("express");
const { getDashboardAnalytics } = require("../controllers/analyticsController");
const { auth, requireRoles } = require("../middlewares/auth");
const asyncHandler = require("../middlewares/asyncHandler");
const requireFeature = require("../middlewares/requireFeature");

const router = express.Router();
router.use(auth);
router.use(requireFeature("analytics"));

router.get("/dashboard", requireRoles("Admin", "HR", "Recruiter"), asyncHandler(getDashboardAnalytics));

module.exports = router;
