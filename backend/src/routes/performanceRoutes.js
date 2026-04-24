const express = require("express");
const {
  createOKR,
  listOKRs,
  createAppraisalCycle,
  listAppraisalCycles,
  submitRating,
  listRatings
} = require("../controllers/performanceController");
const { auth, requireRoles } = require("../middlewares/auth");
const asyncHandler = require("../middlewares/asyncHandler");
const requireFeature = require("../middlewares/requireFeature");

const router = express.Router();
router.use(auth);
router.use(requireFeature("performance"));

router.get("/okrs", asyncHandler(listOKRs));
router.post("/okrs", requireRoles("Admin", "HR"), asyncHandler(createOKR));
router.get("/cycles", asyncHandler(listAppraisalCycles));
router.post("/cycles", requireRoles("Admin", "HR"), asyncHandler(createAppraisalCycle));
router.post("/ratings", requireRoles("Admin", "HR"), asyncHandler(submitRating));
router.get("/ratings/:cycleId", asyncHandler(listRatings));

module.exports = router;
