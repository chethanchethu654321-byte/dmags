const express = require("express");
const { assignShift, listShifts } = require("../controllers/shiftController");
const { auth, requireRoles } = require("../middlewares/auth");
const asyncHandler = require("../middlewares/asyncHandler");
const validate = require("../middlewares/validate");
const { shiftAssign } = require("../validation/schemas");

const router = express.Router();
router.use(auth);

router.get("/", asyncHandler(listShifts));
router.post("/", requireRoles("Admin", "HR"), validate({ body: shiftAssign }), asyncHandler(assignShift));

module.exports = router;
