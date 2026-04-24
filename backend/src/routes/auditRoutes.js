const express = require("express");
const { listAuditLogs, listActivityLogs } = require("../controllers/auditController");
const { auth, requireRoles } = require("../middlewares/auth");
const asyncHandler = require("../middlewares/asyncHandler");
const requirePermission = require("../middlewares/requirePermission");

const router = express.Router();
router.use(auth);
router.get("/logs", requireRoles("Admin"), requirePermission("audit.read"), asyncHandler(listAuditLogs));
router.get("/activity", requireRoles("Admin"), requirePermission("audit.read"), asyncHandler(listActivityLogs));

module.exports = router;
