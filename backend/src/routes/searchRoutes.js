const express = require("express");
const { unifiedSearch } = require("../controllers/searchController");
const { auth, requireRoles } = require("../middlewares/auth");
const asyncHandler = require("../middlewares/asyncHandler");

const router = express.Router();

router.use(auth);
// Employees have no cross-record search surface; recruiting/HR roles only.
router.get("/", requireRoles("Admin", "HR", "Recruiter"), asyncHandler(unifiedSearch));

module.exports = router;
