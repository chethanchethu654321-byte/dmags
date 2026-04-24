const AuditLog = require("../models/AuditLog");
const ActivityLog = require("../models/ActivityLog");

const listAuditLogs = async (req, res) => {
  const page = Math.max(Number(req.query.page) || 1, 1);
  const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 200);
  const skip = (page - 1) * limit;
  const [items, total] = await Promise.all([
    AuditLog.find({ companyId: req.user.companyId })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate("actorUserId", "name email role")
      .lean(),
    AuditLog.countDocuments({ companyId: req.user.companyId })
  ]);
  return res.json({ items, page, limit, total });
};

const listActivityLogs = async (req, res) => {
  const page = Math.max(Number(req.query.page) || 1, 1);
  const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 200);
  const skip = (page - 1) * limit;
  const [items, total] = await Promise.all([
    ActivityLog.find({ companyId: req.user.companyId })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate("userId", "name email role")
      .lean(),
    ActivityLog.countDocuments({ companyId: req.user.companyId })
  ]);
  return res.json({ items, page, limit, total });
};

module.exports = { listAuditLogs, listActivityLogs };
