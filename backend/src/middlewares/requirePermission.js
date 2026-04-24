const { hasPermission } = require("../services/permissions");

const requirePermission = (permissionKey) => (req, res, next) => {
  if (!req.user) return res.status(401).json({ message: "Unauthorized" });
  if (!hasPermission(req.user.role, permissionKey)) {
    return res.status(403).json({ message: "You do not have permission for this action" });
  }
  return next();
};

module.exports = requirePermission;
