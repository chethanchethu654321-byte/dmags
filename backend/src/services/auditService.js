const AuditLog = require("../models/AuditLog");

const recordAudit = async ({ companyId, actorUserId, action, resourceType = "", resourceId = "", metadata = {}, req }) => {
  try {
    await AuditLog.create({
      companyId,
      actorUserId,
      action,
      resourceType,
      resourceId: resourceId ? String(resourceId) : "",
      metadata,
      ip: req?.ip || req?.headers?.["x-forwarded-for"]?.split?.(",")?.[0]?.trim() || "",
      userAgent: req?.headers?.["user-agent"] || ""
    });
  } catch (e) {
    console.error("audit log failed", e.message);
  }
};

module.exports = { recordAudit };
