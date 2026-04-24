const mongoose = require("mongoose");
const ActivityLog = require("../models/ActivityLog");

const mutating = new Set(["POST", "PUT", "PATCH", "DELETE"]);

const activityLogger = (req, res, next) => {
  const start = Date.now();
  const fullPath = (req.originalUrl || req.url || "").split("?")[0] || "";

  res.on("finish", () => {
    if (!fullPath.startsWith("/api")) return;
    if (!mutating.has(req.method)) return;
    if (res.statusCode >= 500) return;
    const payload = req.authPayload;
    if (!payload?.companyId || !payload?.userId) return;
    const durationMs = Date.now() - start;
    ActivityLog.create({
      companyId: new mongoose.Types.ObjectId(payload.companyId),
      userId: new mongoose.Types.ObjectId(payload.userId),
      method: req.method,
      path: fullPath,
      statusCode: res.statusCode,
      durationMs
    }).catch(() => {});
  });
  next();
};

module.exports = activityLogger;
