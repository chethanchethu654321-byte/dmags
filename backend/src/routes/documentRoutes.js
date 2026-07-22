const express = require("express");
const multer = require("multer");
const {
  uploadDocument,
  listDocuments,
  downloadDocument,
  deleteDocument
} = require("../controllers/documentController");
const { auth, requireRoles } = require("../middlewares/auth");
const asyncHandler = require("../middlewares/asyncHandler");
const { sensitiveOpLimiter } = require("../middlewares/configureSecurity");

// 10 MB cap keeps documents under Mongo's 16 MB per-document limit.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 }
});

const router = express.Router();
router.use(auth);

router.get("/", asyncHandler(listDocuments));
router.get("/:id/download", asyncHandler(downloadDocument));
router.post("/", requireRoles("Admin", "HR"), sensitiveOpLimiter, upload.single("file"), asyncHandler(uploadDocument));
router.delete("/:id", requireRoles("Admin", "HR"), asyncHandler(deleteDocument));

module.exports = router;
