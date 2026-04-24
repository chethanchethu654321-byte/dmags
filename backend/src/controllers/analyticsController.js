const mongoose = require("mongoose");
const Candidate = require("../models/Candidate");
const Employee = require("../models/Employee");
const Payroll = require("../models/Payroll");
const Attendance = require("../models/Attendance");
const Leave = require("../models/Leave");
const Reimbursement = require("../models/Reimbursement");

const parseRange = (req) => {
  const from = req.query.from ? new Date(req.query.from) : null;
  const to = req.query.to ? new Date(req.query.to) : null;
  const valid = from && to && !Number.isNaN(from.getTime()) && !Number.isNaN(to.getTime()) && from <= to;
  return valid ? { from, to } : null;
};

const getDashboardAnalytics = async (req, res) => {
  const companyObjectId = new mongoose.Types.ObjectId(req.user.companyId);
  const range = parseRange(req);

  const candidateMatch = { companyId: companyObjectId };
  if (range) {
    candidateMatch.createdAt = { $gte: range.from, $lte: range.to };
  }

  const payrollMatch = { companyId: companyObjectId };
  if (range) {
    payrollMatch.createdAt = { $gte: range.from, $lte: range.to };
  }

  const attendanceMatch = { companyId: companyObjectId };
  if (range) {
    attendanceMatch.date = { $gte: range.from, $lte: range.to };
  }

  const leaveMatch = { companyId: companyObjectId };
  if (range) {
    leaveMatch.createdAt = { $gte: range.from, $lte: range.to };
  }

  const reimbursementMatch = { companyId: companyObjectId };
  if (range) {
    reimbursementMatch.createdAt = { $gte: range.from, $lte: range.to };
  }

  const [candidateStages, payrollTotals, attendanceStatus, leaveStatus, reimbursementStatus, headcount] = await Promise.all([
    Candidate.aggregate([
      { $match: candidateMatch },
      { $group: { _id: "$stage", count: { $sum: 1 } } },
      { $sort: { count: -1 } }
    ]),
    Payroll.aggregate([
      { $match: payrollMatch },
      { $group: { _id: "$month", totalNetPay: { $sum: "$netPay" } } },
      { $sort: { _id: -1 } },
      { $limit: 6 }
    ]),
    Attendance.aggregate([
      { $match: attendanceMatch },
      { $group: { _id: "$status", count: { $sum: 1 } } }
    ]),
    Leave.aggregate([{ $match: leaveMatch }, { $group: { _id: "$status", count: { $sum: 1 } } }]),
    Reimbursement.aggregate([
      { $match: reimbursementMatch },
      { $group: { _id: "$status", amount: { $sum: "$amount" } } }
    ]),
    Employee.countDocuments({ companyId: req.user.companyId })
  ]);

  return res.json({
    meta: {
      headcountDefinition: "Active employee records in tenant (not filtered by date range)",
      dateRangeApplied: Boolean(range),
      from: range ? range.from.toISOString() : null,
      to: range ? range.to.toISOString() : null
    },
    headcount,
    candidateStages,
    payrollTotals,
    attendanceStatus,
    leaveStatus,
    reimbursementStatus
  });
};

module.exports = {
  getDashboardAnalytics
};
