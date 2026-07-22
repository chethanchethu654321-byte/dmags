const User = require("../models/User");
const Employee = require("../models/Employee");
const Leave = require("../models/Leave");
const Attendance = require("../models/Attendance");
const Reimbursement = require("../models/Reimbursement");
const Notification = require("../models/Notification");
const { recordAudit } = require("../services/auditService");
const { revokeAllUserSessions } = require("../services/authSessions");

/**
 * GDPR/DPDP data-subject access request: exports everything the workspace holds
 * about one user. Admin-only, tenant-scoped.
 */
const exportUserData = async (req, res) => {
  const user = await User.findOne({ _id: req.params.userId, companyId: req.user.companyId })
    .select("-password -mfaSecret -mfaPendingSecret -mfaBackupCodes")
    .lean();
  if (!user) return res.status(404).json({ message: "User not found in this tenant" });

  const employee = await Employee.findOne({ userId: user._id, companyId: req.user.companyId }).lean();
  const empId = employee?._id;
  const [leaves, attendance, reimbursements, notifications] = await Promise.all([
    empId ? Leave.find({ companyId: req.user.companyId, employeeId: empId }).lean() : [],
    empId ? Attendance.find({ companyId: req.user.companyId, employeeId: empId }).lean() : [],
    empId ? Reimbursement.find({ companyId: req.user.companyId, employeeId: empId }).lean() : [],
    Notification.find({ companyId: req.user.companyId, userId: user._id }).lean()
  ]);

  await recordAudit({
    companyId: req.user.companyId,
    actorUserId: req.user.userId,
    action: "privacy.data_exported",
    resourceType: "User",
    resourceId: user._id,
    metadata: {},
    req
  });

  return res.json({
    generatedAt: new Date().toISOString(),
    subject: { user, employee: employee || null },
    records: { leaves, attendance, reimbursements, notifications }
  });
};

/**
 * Right to erasure: anonymizes the user's PII in place (name/email redacted,
 * login disabled, MFA cleared) while retaining records for legal/audit
 * integrity. Irreversible.
 */
const eraseUserData = async (req, res) => {
  const user = await User.findOne({ _id: req.params.userId, companyId: req.user.companyId });
  if (!user) return res.status(404).json({ message: "User not found in this tenant" });
  if (String(user._id) === String(req.user.userId)) {
    return res.status(400).json({ message: "You cannot erase your own account while signed in." });
  }

  const anonymizedEmail = `redacted+${user._id}@deleted.invalid`;
  user.name = "Redacted User";
  user.email = anonymizedEmail;
  user.disabledAt = new Date();
  user.mfaEnabled = false;
  user.mfaSecret = null;
  user.mfaPendingSecret = null;
  user.mfaBackupCodes = [];
  await user.save();
  await revokeAllUserSessions(user._id);

  // Scrub PII on the linked employee record while keeping the row for integrity.
  await Employee.updateOne(
    { userId: user._id, companyId: req.user.companyId },
    { $set: { status: "Exited", exitType: "Other", exitReason: "Data erasure request", staffingMeta: undefined } }
  );

  await recordAudit({
    companyId: req.user.companyId,
    actorUserId: req.user.userId,
    action: "privacy.data_erased",
    resourceType: "User",
    resourceId: user._id,
    metadata: {},
    req
  });

  return res.json({ message: "User data anonymized and account disabled.", userId: user._id });
};

module.exports = { exportUserData, eraseUserData };
