const express = require("express");
const {
  createReimbursement,
  updateReimbursementStatus,
  listReimbursements
} = require("../controllers/reimbursementController");
const { auth, requireRoles } = require("../middlewares/auth");
const asyncHandler = require("../middlewares/asyncHandler");
const validate = require("../middlewares/validate");
const { reimbursementCreate, reimbursementStatusUpdate } = require("../validation/schemas");

const router = express.Router();
router.use(auth);

router.get("/", asyncHandler(listReimbursements));
router.post("/", requireRoles("Employee", "Recruiter", "Admin", "HR"), validate({ body: reimbursementCreate }), asyncHandler(createReimbursement));
router.put(
  "/:id/status",
  requireRoles("Admin"),
  validate({ body: reimbursementStatusUpdate }),
  asyncHandler(updateReimbursementStatus)
);

module.exports = router;
