const express = require("express");
const {
  configureChain,
  listChains,
  listRequests,
  listPendingForMe,
  actOnRequest
} = require("../controllers/approvalController");
const { auth, requireRoles } = require("../middlewares/auth");
const asyncHandler = require("../middlewares/asyncHandler");
const validate = require("../middlewares/validate");
const { approvalChainConfigure, approvalAct, entityTypeParam } = require("../validation/schemas");

const router = express.Router();
router.use(auth);

// Chain configuration — Admin only.
router.get("/chains", requireRoles("Admin", "HR"), asyncHandler(listChains));
router.put(
  "/chains/:entityType",
  requireRoles("Admin"),
  validate({ params: entityTypeParam, body: approvalChainConfigure }),
  asyncHandler(configureChain)
);

// Requests.
router.get("/", requireRoles("Admin", "HR", "Recruiter"), asyncHandler(listRequests));
router.get("/pending", requireRoles("Admin", "HR", "Recruiter"), asyncHandler(listPendingForMe));
router.post("/:id/act", requireRoles("Admin", "HR", "Recruiter"), validate({ body: approvalAct }), asyncHandler(actOnRequest));

module.exports = router;
