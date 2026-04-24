const express = require("express");
const {
  createReimbursement,
  updateReimbursementStatus,
  listReimbursements
} = require("../controllers/reimbursementController");
const { auth, requireRoles } = require("../middlewares/auth");
const asyncHandler = require("../middlewares/asyncHandler");

const router = express.Router();
router.use(auth);

router.get("/", asyncHandler(listReimbursements));
router.post("/", requireRoles("Employee", "Admin", "HR"), asyncHandler(createReimbursement));
router.put("/:id/status", requireRoles("Admin", "HR"), asyncHandler(updateReimbursementStatus));

module.exports = router;
