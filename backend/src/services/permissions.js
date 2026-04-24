const ROLE_MATRIX = {
  "billing.manage": ["Admin"],
  "company.settings": ["Admin"],
  "company.users": ["Admin"],
  "hr.advanced": ["Admin", "HR"],
  "recruiting.full": ["Admin", "HR", "Recruiter"],
  "audit.read": ["Admin"],
  "integrations.configure": ["Admin"]
};

const hasPermission = (role, permissionKey) => {
  const allowed = ROLE_MATRIX[permissionKey];
  if (!allowed) return false;
  return allowed.includes(role);
};

module.exports = { ROLE_MATRIX, hasPermission };
