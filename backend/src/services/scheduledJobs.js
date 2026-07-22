const Company = require("../models/Company");
const Employee = require("../models/Employee");
const LeaveBalance = require("../models/LeaveBalance");
const User = require("../models/User");
const Notification = require("../models/Notification");
const { logger } = require("../config/observability");

const currentMonth = () => new Date().toISOString().slice(0, 7);

/**
 * Accrues monthly Annual-leave allocation for every active employee in a tenant.
 * Idempotent per month via LeaveBalance.accruedMonths, so re-running (or a
 * retried cron) never double-credits. Returns the number of balances accrued.
 */
const accrueMonthlyLeave = async ({ companyId, month = currentMonth(), perMonth = 1.5, cap = 24 } = {}) => {
  const year = Number(month.slice(0, 4));
  const employees = await Employee.find({ companyId, status: { $ne: "Exited" } }).select("_id").lean();
  let accrued = 0;
  for (const emp of employees) {
    const balance = await LeaveBalance.findOneAndUpdate(
      { companyId, employeeId: emp._id, leaveType: "Annual", year },
      { $setOnInsert: { allocated: 0, used: 0 } },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
    if (balance.accruedMonths.includes(month)) continue;
    balance.allocated = Math.min(cap, Math.round((balance.allocated + perMonth) * 100) / 100);
    balance.accruedMonths.push(month);
    await balance.save();
    accrued += 1;
  }
  return { companyId: String(companyId), month, accrued };
};

/**
 * Notifies workspace admins whose trial ends within `withinDays` and who have
 * no active paid subscription. Deduped by skipping admins who already have an
 * unread trial reminder, so daily runs don't spam.
 */
const sendTrialReminders = async ({ withinDays = 5 } = {}) => {
  const now = Date.now();
  const cutoff = new Date(now + withinDays * 24 * 60 * 60 * 1000);
  const companies = await Company.find({
    subscriptionStatus: "trialing",
    trialEndsAt: { $gte: new Date(now), $lte: cutoff },
    stripeSubscriptionId: { $in: [null, ""] },
    razorpaySubscriptionId: { $in: [null, ""] }
  })
    .select("_id name trialEndsAt")
    .lean();

  let notified = 0;
  for (const company of companies) {
    const admins = await User.find({ companyId: company._id, role: "Admin", disabledAt: null }).select("_id").lean();
    for (const admin of admins) {
      const existing = await Notification.findOne({
        companyId: company._id,
        userId: admin._id,
        type: "billing.trial_reminder",
        readAt: null
      })
        .select("_id")
        .lean();
      if (existing) continue;
      await Notification.create({
        companyId: company._id,
        userId: admin._id,
        type: "billing.trial_reminder",
        title: "Your trial is ending soon",
        body: `Your TalentOS trial ends on ${new Date(company.trialEndsAt).toISOString().slice(0, 10)}. Choose a plan to avoid interruption.`,
        link: "/dashboard/billing"
      });
      notified += 1;
    }
  }
  return { companies: companies.length, notified };
};

/** Runs all daily jobs (accrual is monthly-idempotent so daily invocation is safe). */
const runDailyJobs = async () => {
  try {
    const reminders = await sendTrialReminders({});
    const companies = await Company.find({ isActive: true }).select("_id").lean();
    let totalAccrued = 0;
    for (const c of companies) {
      const r = await accrueMonthlyLeave({ companyId: c._id });
      totalAccrued += r.accrued;
    }
    logger.info({ reminders, totalAccrued }, "Daily scheduled jobs completed");
  } catch (err) {
    logger.error({ err }, "Daily scheduled jobs failed");
  }
};

module.exports = { accrueMonthlyLeave, sendTrialReminders, runDailyJobs, currentMonth };
