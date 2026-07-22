const Notification = require("../models/Notification");
const { parseListPagination } = require("../utils/listPagination");

const listNotifications = async (req, res) => {
  const { page, limit, skip } = parseListPagination(req.query, { defaultLimit: 20, maxLimit: 50 });
  const filter = { companyId: req.user.companyId, userId: req.user.userId };
  if (String(req.query.unread) === "true") filter.readAt = null;
  const [data, total, unread] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    Notification.countDocuments(filter),
    Notification.countDocuments({ companyId: req.user.companyId, userId: req.user.userId, readAt: null })
  ]);
  return res.json({ page, limit, total, unread, data });
};

const unreadCount = async (req, res) => {
  const unread = await Notification.countDocuments({
    companyId: req.user.companyId,
    userId: req.user.userId,
    readAt: null
  });
  return res.json({ unread });
};

const markRead = async (req, res) => {
  const n = await Notification.findOneAndUpdate(
    { _id: req.params.id, companyId: req.user.companyId, userId: req.user.userId },
    { $set: { readAt: new Date() } },
    { new: true }
  );
  if (!n) return res.status(404).json({ message: "Notification not found" });
  return res.json(n);
};

const markAllRead = async (req, res) => {
  await Notification.updateMany(
    { companyId: req.user.companyId, userId: req.user.userId, readAt: null },
    { $set: { readAt: new Date() } }
  );
  return res.json({ message: "All notifications marked read" });
};

module.exports = { listNotifications, unreadCount, markRead, markAllRead };
