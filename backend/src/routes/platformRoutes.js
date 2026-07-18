const express = require("express");
const platformAdmin = require("../middlewares/platformAdmin");
const asyncHandler = require("../middlewares/asyncHandler");
const { listTenants, getTenant, setTenantActive, extendTrial } = require("../controllers/platformController");

const router = express.Router();

// Operator-only, cross-tenant routes. Guarded by PLATFORM_ADMIN_KEY, never JWT.
router.use(platformAdmin);

router.get("/tenants", asyncHandler(listTenants));
router.get("/tenants/:id", asyncHandler(getTenant));
router.post("/tenants/:id/active", asyncHandler(setTenantActive));
router.post("/tenants/:id/extend-trial", asyncHandler(extendTrial));

module.exports = router;
