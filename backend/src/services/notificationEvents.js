const User = require("../models/User");
const Company = require("../models/Company");
const { sendMail, isConfigured } = require("./emailService");

const notifyAdminsHr = async (companyId, subject, text) => {
  if (!isConfigured()) return;
  const recipients = await User.find({
    companyId,
    role: { $in: ["Admin", "HR"] }
  })
    .select("email")
    .lean();
  const company = await Company.findById(companyId).select("name notificationSettings").lean();
  if (company?.notificationSettings?.emailDigest === false) return;
  for (const r of recipients) {
    if (!r.email) continue;
    try {
      await sendMail({ to: r.email, subject, text });
    } catch (e) {
      console.error("notifyAdminsHr email failed", e.message);
    }
  }
};

const notifyLeaveApplicant = async ({ leave, status, companyId }) => {
  if (!isConfigured()) return;
  const Employee = require("../models/Employee");
  const emp = await Employee.findOne({ _id: leave.employeeId, companyId }).lean();
  if (!emp) return;
  const user = await User.findById(emp.userId).select("email name").lean();
  if (!user?.email) return;
  const company = await Company.findById(companyId).select("name notificationSettings").lean();
  if (company?.notificationSettings?.emailDigest === false) return;
  try {
    await sendMail({
      to: user.email,
      subject: `Leave ${status} — ${company?.name || "TalentOS"}`,
      text: `Hi ${user.name || ""},\n\nYour ${leave.leaveType} leave from ${leave.fromDate} to ${leave.toDate} was ${status}.\n\n— TalentOS`
    });
  } catch (e) {
    console.error("notifyLeaveApplicant failed", e.message);
  }
};

const notifyNewLeaveRequest = async (leave, companyId) => {
  const company = await Company.findById(companyId).select("name").lean();
  const subject = `New leave request — ${company?.name || "TalentOS"}`;
  const text = `A new leave request (${leave.leaveType}) requires review. Days: ${leave.days}. Reason: ${leave.reason || "—"}.`;
  await notifyAdminsHr(companyId, subject, text);
};

module.exports = { notifyAdminsHr, notifyLeaveApplicant, notifyNewLeaveRequest };
