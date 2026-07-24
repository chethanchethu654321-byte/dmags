const express = require("express");
const { listPayrolls } = require("../controllers/payrollController");
const { auth } = require("../middlewares/auth");
const asyncHandler = require("../middlewares/asyncHandler");

const router = express.Router();

router.use(auth);

// Basic payroll was merged into statutory payroll: the run and mark-paid write
// paths are retired (POST / and PUT /:id/paid). Run payroll via
// POST /api/payroll/statutory/run instead. This GET remains so historical basic
// payroll records stay readable for analytics and CSV export.
router.get("/", asyncHandler(listPayrolls));

module.exports = router;
