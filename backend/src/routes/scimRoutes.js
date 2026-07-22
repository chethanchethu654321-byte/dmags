const express = require("express");
const { createUser, listUsers, getUser, patchUser, deleteUser } = require("../controllers/scimController");
const apiKeyAuth = require("../middlewares/apiKeyAuth");
const asyncHandler = require("../middlewares/asyncHandler");

// SCIM 2.0 provisioning. Authenticated by a tenant API key (read_write scope
// for writes) presented as a Bearer token, per the standard IdP pattern.
const router = express.Router();
router.use(express.json({ type: ["application/json", "application/scim+json"] }));
router.use(apiKeyAuth);

router.post("/Users", asyncHandler(createUser));
router.get("/Users", asyncHandler(listUsers));
router.get("/Users/:id", asyncHandler(getUser));
router.patch("/Users/:id", asyncHandler(patchUser));
router.put("/Users/:id", asyncHandler(patchUser));
router.delete("/Users/:id", asyncHandler(deleteUser));

module.exports = router;
