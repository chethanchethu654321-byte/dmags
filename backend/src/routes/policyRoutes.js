const express = require("express");
const { upsertPolicy, getPolicy } = require("../controllers/policyController");
const { auth, requireRoles } = require("../middlewares/auth");
const asyncHandler = require("../middlewares/asyncHandler");

const router = express.Router();
router.use(auth);

router.get("/", requireRoles("Admin", "HR"), asyncHandler(getPolicy));
router.put("/", requireRoles("Admin", "HR"), asyncHandler(upsertPolicy));

module.exports = router;
