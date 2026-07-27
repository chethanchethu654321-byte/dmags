const express = require("express");
const {
  recruitmentFunnel,
  offerReport,
  attritionReport,
  headcountReport,
  metricsSummary,
  recruiterPerformance
} = require("../controllers/reportsController");
const { auth, requireRoles } = require("../middlewares/auth");
const asyncHandler = require("../middlewares/asyncHandler");
const requireFeature = require("../middlewares/requireFeature");

const router = express.Router();
router.use(auth);
router.use(requireFeature("analytics"));
router.use(requireRoles("Admin", "HR", "Recruiter"));

router.get("/metrics", asyncHandler(metricsSummary));
router.get("/recruiter-performance", asyncHandler(recruiterPerformance));
router.get("/recruitment-funnel", asyncHandler(recruitmentFunnel));
router.get("/offers", asyncHandler(offerReport));
router.get("/attrition", asyncHandler(attritionReport));
router.get("/headcount", asyncHandler(headcountReport));

module.exports = router;
