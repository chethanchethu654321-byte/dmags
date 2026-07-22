const express = require("express");
const platformAdmin = require("../middlewares/platformAdmin");
const { platformLogin } = require("../middlewares/platformAdmin");
const asyncHandler = require("../middlewares/asyncHandler");
const { authIpLimiter } = require("../middlewares/configureSecurity");
const { listTenants, getTenant, setTenantActive, extendTrial } = require("../controllers/platformController");

const router = express.Router();

// Exchange the master key (sent once) for a short-lived operator token. The
// browser never stores the master key (TOS-024). Rate-limited like auth.
router.post("/login", authIpLimiter, platformLogin);

// Operator-only, cross-tenant routes. Guarded by a platform token or the key.
router.use(platformAdmin);

router.get("/tenants", asyncHandler(listTenants));
router.get("/tenants/:id", asyncHandler(getTenant));
router.post("/tenants/:id/active", asyncHandler(setTenantActive));
router.post("/tenants/:id/extend-trial", asyncHandler(extendTrial));

module.exports = router;
