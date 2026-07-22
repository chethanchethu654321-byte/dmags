// @ts-check
const Leave = require("../models/Leave");
const LeaveBalance = require("../models/LeaveBalance");

/**
 * Applies an Approved/Rejected decision to a leave: settles the leave balance
 * (deduct on approve, restore on reject-of-approved) and sets the status.
 * Pure of HTTP concerns so it can be called from the controller (direct path)
 * and the approval-chain finalizer alike.
 *
 * @param {{ companyId: any, leaveId: any, status: "Approved"|"Rejected" }} params
 * @returns {Promise<{ leave?: any, error?: string, status?: number }>}
 */
const settleLeaveDecision = async ({ companyId, leaveId, status }) => {
  const leaveRecord = await Leave.findOne({ _id: leaveId, companyId });
  if (!leaveRecord) return { error: "Leave not found", status: 404 };

  if (status === "Approved" && leaveRecord.status !== "Approved") {
    const year = new Date(leaveRecord.fromDate).getUTCFullYear();
    const balance = await LeaveBalance.findOneAndUpdate(
      { companyId, employeeId: leaveRecord.employeeId, leaveType: leaveRecord.leaveType, year },
      { $setOnInsert: { allocated: 12, used: 0 } },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
    const available = balance.allocated - balance.used;
    if (leaveRecord.days > available) return { error: "Insufficient leave balance", status: 409 };
    balance.used += leaveRecord.days;
    await balance.save();
  }

  if (status === "Rejected" && leaveRecord.status === "Approved") {
    const year = new Date(leaveRecord.fromDate).getUTCFullYear();
    const balance = await LeaveBalance.findOne({
      companyId,
      employeeId: leaveRecord.employeeId,
      leaveType: leaveRecord.leaveType,
      year
    });
    if (balance) {
      balance.used = Math.max(0, balance.used - leaveRecord.days);
      await balance.save();
    }
  }

  const leave = await Leave.findOneAndUpdate({ _id: leaveId, companyId }, { status }, { new: true });
  return { leave };
};

module.exports = { settleLeaveDecision };
