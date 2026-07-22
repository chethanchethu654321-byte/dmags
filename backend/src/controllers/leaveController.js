const Leave = require("../models/Leave");
const Employee = require("../models/Employee");
const LeaveBalance = require("../models/LeaveBalance");
const { notifyNewLeaveRequest, notifyLeaveApplicant } = require("../services/notificationEvents");
const { findEmployeeForUser } = require("../services/accessScope");
const { checkTransition } = require("../services/statusTransitions");
const { recordAudit } = require("../services/auditService");
const { computeWorkingDays, rangesOverlap } = require("../services/leaveCalc");
const { notifyUser, notifyRole } = require("../services/notify");

const applyLeave = async (req, res) => {
  const { employeeId, fromDate, toDate, leaveType = "Annual", reason } = req.body;
  if (!employeeId || !fromDate || !toDate || !reason) {
    return res.status(400).json({ message: "employeeId, fromDate, toDate, reason are required" });
  }

  const employee = await Employee.findOne({ _id: employeeId, companyId: req.user.companyId }).select("_id").lean();
  if (!employee) return res.status(404).json({ message: "Employee not found in this tenant" });
  if (req.user.role === "Employee") {
    const selfEmployee = await Employee.findOne({
      _id: employeeId,
      companyId: req.user.companyId,
      userId: req.user.userId
    })
      .select("_id")
      .lean();
    if (!selfEmployee) return res.status(403).json({ message: "Employees can apply leave only for themselves" });
  }

  // Working-day count honoring weekends + the company holiday calendar (TOS-007).
  const { days, error } = await computeWorkingDays({ companyId: req.user.companyId, fromDate, toDate });
  if (error) return res.status(400).json({ message: error });
  if (days < 1) {
    return res.status(400).json({ message: "The selected range contains no working days (weekends/holidays only)." });
  }

  // Reject overlap with the employee's existing pending/approved leave.
  const existing = await Leave.find({
    companyId: req.user.companyId,
    employeeId,
    status: { $in: ["Pending", "Approved"] }
  })
    .select("fromDate toDate")
    .lean();
  if (rangesOverlap(fromDate, toDate, existing)) {
    return res.status(409).json({ message: "This leave overlaps an existing pending or approved request." });
  }

  const leave = await Leave.create({
    employeeId,
    leaveType,
    reason,
    fromDate,
    toDate,
    days,
    companyId: req.user.companyId
  });
  void notifyNewLeaveRequest(leave, req.user.companyId);
  void notifyRole({
    companyId: req.user.companyId,
    roles: ["Admin", "HR"],
    type: "leave.requested",
    title: "New leave request",
    body: `${days} day(s) of ${leaveType} leave awaiting approval.`,
    link: "/dashboard/hr#leaves"
  });
  return res.status(201).json(leave);
};

const updateLeaveStatus = async (req, res) => {
  const { status } = req.body;
  if (!["Approved", "Rejected"].includes(status)) {
    return res.status(400).json({ message: "Status must be Approved or Rejected" });
  }

  const leaveRecord = await Leave.findOne({ _id: req.params.id, companyId: req.user.companyId });
  if (!leaveRecord) return res.status(404).json({ message: "Leave not found" });

  const transitionError = checkTransition("leave", leaveRecord.status, status);
  if (transitionError) return res.status(409).json({ message: transitionError });

  if (status === "Approved" && leaveRecord.status !== "Approved") {
    const year = new Date(leaveRecord.fromDate).getUTCFullYear();
    const balance = await LeaveBalance.findOneAndUpdate(
      {
        companyId: req.user.companyId,
        employeeId: leaveRecord.employeeId,
        leaveType: leaveRecord.leaveType,
        year
      },
      { $setOnInsert: { allocated: 12, used: 0 } },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    const available = balance.allocated - balance.used;
    if (leaveRecord.days > available) {
      return res.status(409).json({ message: "Insufficient leave balance" });
    }

    balance.used += leaveRecord.days;
    await balance.save();
  }

  if (status === "Rejected" && leaveRecord.status === "Approved") {
    const year = new Date(leaveRecord.fromDate).getUTCFullYear();
    const balance = await LeaveBalance.findOne({
      companyId: req.user.companyId,
      employeeId: leaveRecord.employeeId,
      leaveType: leaveRecord.leaveType,
      year
    });
    if (balance) {
      balance.used = Math.max(0, balance.used - leaveRecord.days);
      await balance.save();
    }
  }

  const leave = await Leave.findOneAndUpdate(
    { _id: req.params.id, companyId: req.user.companyId },
    { status },
    { new: true }
  );
  void notifyLeaveApplicant({ leave, status, companyId: req.user.companyId });
  // In-app notification to the applicant's user account.
  void (async () => {
    const emp = await Employee.findOne({ _id: leave.employeeId, companyId: req.user.companyId }).select("userId").lean();
    if (emp?.userId) {
      await notifyUser({
        companyId: req.user.companyId,
        userId: emp.userId,
        type: "leave.decided",
        title: `Leave ${status.toLowerCase()}`,
        body: `Your ${leave.days} day(s) leave request was ${status.toLowerCase()}.`,
        link: "/dashboard/employee#leaves"
      });
    }
  })();
  await recordAudit({
    companyId: req.user.companyId,
    actorUserId: req.user.userId,
    action: "leave.status_changed",
    resourceType: "Leave",
    resourceId: leave._id,
    metadata: { to: status, days: leave.days },
    req
  });
  return res.json(leave);
};

const listLeaves = async (req, res) => {
  if (req.user.role === "Recruiter") {
    return res.status(403).json({ message: "Forbidden" });
  }

  const page = Math.max(Number(req.query.page) || 1, 1);
  const limit = Math.min(Math.max(Number(req.query.limit) || 20, 1), 100);
  const skip = (page - 1) * limit;

  const filter = { companyId: req.user.companyId };
  if (req.user.role === "Employee") {
    const self = await findEmployeeForUser(req.user.companyId, req.user.userId);
    if (!self) {
      return res.json({ page: 1, limit, data: [] });
    }
    filter.employeeId = self._id;
  } else if (req.user.role !== "Admin" && req.user.role !== "HR") {
    return res.status(403).json({ message: "Forbidden" });
  }

  const leaves = await Leave.find(filter)
    .sort({ createdAt: -1 })
    .skip(skip)
    .limit(limit)
    .lean();
  return res.json({ page, limit, data: leaves });
};

module.exports = {
  applyLeave,
  updateLeaveStatus,
  listLeaves
};
