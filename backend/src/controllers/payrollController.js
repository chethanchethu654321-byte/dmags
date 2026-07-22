const mongoose = require("mongoose");
const Payroll = require("../models/Payroll");
const Employee = require("../models/Employee");
const PayrollComponent = require("../models/PayrollComponent");
const Bonus = require("../models/Bonus");
const { recordAudit } = require("../services/auditService");

const runPayroll = async (req, res) => {
  const { employeeId, month, baseSalary, deductions = 0, bonus = 0 } = req.body;
  const monthRegex = /^\d{4}-(0[1-9]|1[0-2])$/;
  if (!employeeId || !monthRegex.test(String(month || ""))) {
    return res.status(400).json({ message: "Valid employeeId and month(YYYY-MM) are required" });
  }

  const employee = await Employee.findOne({ _id: employeeId, companyId: req.user.companyId }).select("_id").lean();
  if (!employee) return res.status(404).json({ message: "Employee not found in this tenant" });

  const normalizedBaseSalary = Number(baseSalary);
  const normalizedDeductions = Number(deductions);
  const normalizedBonus = Number(bonus);

  if (
    !Number.isFinite(normalizedBaseSalary) ||
    !Number.isFinite(normalizedDeductions) ||
    !Number.isFinite(normalizedBonus) ||
    normalizedBaseSalary < 0 ||
    normalizedDeductions < 0 ||
    normalizedBonus < 0
  ) {
    return res.status(400).json({ message: "Invalid payroll amounts" });
  }

  const companyOid = new mongoose.Types.ObjectId(req.user.companyId);
  const employeeOid = new mongoose.Types.ObjectId(employeeId);

  const [componentSums, bonusTableSum] = await Promise.all([
    PayrollComponent.aggregate([
      { $match: { companyId: companyOid, employeeId: employeeOid, month } },
      { $group: { _id: "$componentType", total: { $sum: "$amount" } } }
    ]),
    Bonus.aggregate([
      { $match: { companyId: companyOid, employeeId: employeeOid, month } },
      { $group: { _id: null, total: { $sum: "$amount" } } }
    ])
  ]);

  let componentEarnings = 0;
  let componentDeductions = 0;
  componentSums.forEach((row) => {
    if (row._id === "Earning") componentEarnings += row.total;
    if (row._id === "Deduction") componentDeductions += row.total;
  });
  const bonusFromRecords = bonusTableSum[0]?.total ? Number(bonusTableSum[0].total) : 0;

  const totalEarnings = normalizedBaseSalary + normalizedBonus + bonusFromRecords + componentEarnings;
  const totalDeductions = normalizedDeductions + componentDeductions;
  if (totalDeductions > totalEarnings) {
    return res.status(400).json({ message: "Total deductions exceed total earnings for this pay period" });
  }
  const netPay = Math.round((totalEarnings - totalDeductions) * 100) / 100;

  const payroll = await Payroll.findOneAndUpdate(
    { companyId: req.user.companyId, employeeId, month },
    {
      baseSalary: normalizedBaseSalary,
      deductions: normalizedDeductions,
      bonus: normalizedBonus,
      netPay,
      breakdown: {
        bonusFromRecords,
        componentEarnings,
        componentDeductions,
        totalEarnings,
        totalDeductions
      }
    },
    { new: true, upsert: true, setDefaultsOnInsert: true }
  );
  await recordAudit({
    companyId: req.user.companyId,
    actorUserId: req.user.userId,
    action: "payroll.run",
    resourceType: "Payroll",
    resourceId: payroll._id,
    metadata: { employeeId, month, netPay },
    req
  });
  return res.json(payroll);
};

const markPayrollPaid = async (req, res) => {
  const payroll = await Payroll.findOneAndUpdate(
    { _id: req.params.id, companyId: req.user.companyId },
    { status: "Paid" },
    { new: true }
  );
  if (!payroll) return res.status(404).json({ message: "Payroll record not found" });
  await recordAudit({
    companyId: req.user.companyId,
    actorUserId: req.user.userId,
    action: "payroll.marked_paid",
    resourceType: "Payroll",
    resourceId: payroll._id,
    metadata: { month: payroll.month, netPay: payroll.netPay },
    req
  });
  return res.json(payroll);
};

const listPayrolls = async (req, res) => {
  if (req.user.role !== "Admin" && req.user.role !== "HR") {
    return res.status(403).json({ message: "Forbidden" });
  }

  const page = Math.max(Number(req.query.page) || 1, 1);
  const limit = Math.min(Math.max(Number(req.query.limit) || 20, 1), 100);
  const skip = (page - 1) * limit;

  const payrolls = await Payroll.find({ companyId: req.user.companyId })
    .sort({ createdAt: -1 })
    .skip(skip)
    .limit(limit)
    .lean();
  return res.json({ page, limit, data: payrolls });
};

module.exports = {
  runPayroll,
  markPayrollPaid,
  listPayrolls
};
