const PayrollComponent = require("../models/PayrollComponent");
const Bonus = require("../models/Bonus");
const Employee = require("../models/Employee");
const SalaryRevision = require("../models/SalaryRevision");
const { recordAudit } = require("../services/auditService");

// These feed the statutory payslip run (bonus + variable components are applied
// as month adjustments; salary revisions update the employee's base pay). Fields
// are set explicitly — never spread from req.body — so a client cannot smuggle
// companyId or other columns (was a mass-assignment pattern).

const addVariableComponent = async (req, res) => {
  const { employeeId, month, componentType, name, amount } = req.body;
  const employee = await Employee.findOne({ _id: employeeId, companyId: req.user.companyId }).select("_id").lean();
  if (!employee) return res.status(404).json({ message: "Employee not found in this tenant" });
  const component = await PayrollComponent.create({
    companyId: req.user.companyId,
    employeeId,
    month,
    componentType,
    name,
    amount: Number(amount)
  });
  await recordAudit({
    companyId: req.user.companyId,
    actorUserId: req.user.userId,
    action: "payroll.component_added",
    resourceType: "PayrollComponent",
    resourceId: component._id,
    metadata: { employeeId, month, componentType, amount: component.amount },
    req
  });
  return res.status(201).json(component);
};

const grantBonus = async (req, res) => {
  const { employeeId, month, amount, reason } = req.body;
  const employee = await Employee.findOne({ _id: employeeId, companyId: req.user.companyId }).select("_id").lean();
  if (!employee) return res.status(404).json({ message: "Employee not found in this tenant" });
  const bonus = await Bonus.create({
    companyId: req.user.companyId,
    employeeId,
    month,
    amount: Number(amount),
    ...(reason ? { reason } : {}),
    grantedBy: req.user.userId
  });
  await recordAudit({
    companyId: req.user.companyId,
    actorUserId: req.user.userId,
    action: "payroll.bonus_granted",
    resourceType: "Bonus",
    resourceId: bonus._id,
    metadata: { employeeId, month, amount: bonus.amount },
    req
  });
  return res.status(201).json(bonus);
};

const reviseSalary = async (req, res) => {
  const { employeeId, revisedSalary, effectiveFrom, reason } = req.body;
  const employee = await Employee.findOne({ _id: employeeId, companyId: req.user.companyId });
  if (!employee) return res.status(404).json({ message: "Employee not found in this tenant" });
  const revision = await SalaryRevision.create({
    companyId: req.user.companyId,
    employeeId,
    previousSalary: employee.salary,
    revisedSalary: Number(revisedSalary),
    effectiveFrom,
    ...(reason ? { reason } : {}),
    revisedBy: req.user.userId
  });
  employee.salary = Number(revisedSalary);
  await employee.save();
  await recordAudit({
    companyId: req.user.companyId,
    actorUserId: req.user.userId,
    action: "payroll.salary_revised",
    resourceType: "SalaryRevision",
    resourceId: revision._id,
    metadata: { employeeId, previousSalary: revision.previousSalary, revisedSalary: revision.revisedSalary },
    req
  });
  return res.status(201).json(revision);
};

const getSalaryRevisionHistory = async (req, res) => {
  const history = await SalaryRevision.find({ companyId: req.user.companyId, employeeId: req.params.employeeId })
    .sort({ effectiveFrom: -1 })
    .lean();
  return res.json({ data: history });
};

module.exports = {
  addVariableComponent,
  grantBonus,
  reviseSalary,
  getSalaryRevisionHistory
};
