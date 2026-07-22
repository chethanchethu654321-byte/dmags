const express = require("express");
const { listNotifications, unreadCount, markRead, markAllRead } = require("../controllers/notificationController");
const { auth } = require("../middlewares/auth");
const asyncHandler = require("../middlewares/asyncHandler");

const router = express.Router();
router.use(auth);

router.get("/", asyncHandler(listNotifications));
router.get("/unread-count", asyncHandler(unreadCount));
router.post("/read-all", asyncHandler(markAllRead));
router.post("/:id/read", asyncHandler(markRead));

module.exports = router;
