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
const validate = require("../middlewares/validate");
const { okrCreate, appraisalCycleCreate, ratingCreate } = require("../validation/schemas");

const router = express.Router();
router.use(auth);
router.use(requireFeature("performance"));

router.get("/okrs", asyncHandler(listOKRs));
router.post("/okrs", requireRoles("Admin", "HR"), validate({ body: okrCreate }), asyncHandler(createOKR));
router.get("/cycles", asyncHandler(listAppraisalCycles));
router.post("/cycles", requireRoles("Admin", "HR"), validate({ body: appraisalCycleCreate }), asyncHandler(createAppraisalCycle));
router.post("/ratings", requireRoles("Admin", "HR"), validate({ body: ratingCreate }), asyncHandler(submitRating));
router.get("/ratings/:cycleId", asyncHandler(listRatings));

module.exports = router;
