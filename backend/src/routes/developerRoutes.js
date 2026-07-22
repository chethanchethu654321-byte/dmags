const express = require("express");
const { z } = require("zod");
const {
  createApiKey,
  listApiKeys,
  revokeApiKey,
  createWebhook,
  listWebhooks,
  deleteWebhook
} = require("../controllers/integrationsApiController");
const { auth, requireRoles } = require("../middlewares/auth");
const asyncHandler = require("../middlewares/asyncHandler");
const validate = require("../middlewares/validate");
const { shortText } = require("../validation/common");

const apiKeyCreate = z.object({
  name: shortText(120),
  scope: z.enum(["read", "read_write"]).optional()
});
const webhookCreate = z.object({
  url: z.string().trim().url().max(2000),
  events: z.array(z.string().trim().max(60)).max(30).optional(),
  kind: z.enum(["generic", "slack"]).optional()
});

const router = express.Router();
router.use(auth);
router.use(requireRoles("Admin"));

router.get("/keys", asyncHandler(listApiKeys));
router.post("/keys", validate({ body: apiKeyCreate }), asyncHandler(createApiKey));
router.delete("/keys/:id", asyncHandler(revokeApiKey));

router.get("/webhooks", asyncHandler(listWebhooks));
router.post("/webhooks", validate({ body: webhookCreate }), asyncHandler(createWebhook));
router.delete("/webhooks/:id", asyncHandler(deleteWebhook));

module.exports = router;
