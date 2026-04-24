const PayrollComponent = require("../models/PayrollComponent");
const Bonus = require("../models/Bonus");
const Employee = require("../models/Employee");
const SalaryRevision = require("../models/SalaryRevision");

const addVariableComponent = async (req, res) => {
  const { employeeId, month } = req.body;
  if (!employeeId || !month) return res.status(400).json({ message: "employeeId and month are required" });
  const employee = await Employee.findOne({ _id: employeeId, companyId: req.user.companyId }).lean();
  if (!employee) return res.status(404).json({ message: "Employee not found in this tenant" });
  const component = await PayrollComponent.create({ ...req.body, companyId: req.user.companyId });
  return res.status(201).json(component);
};

const grantBonus = async (req, res) => {
  const { employeeId, month, amount } = req.body;
  const employee = await Employee.findOne({ _id: employeeId, companyId: req.user.companyId }).lean();
  if (!employee) return res.status(404).json({ message: "Employee not found in this tenant" });
  const bonus = await Bonus.create({ ...req.body, amount: Number(amount), companyId: req.user.companyId, grantedBy: req.user.userId });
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
    reason,
    revisedBy: req.user.userId
  });
  employee.salary = Number(revisedSalary);
  await employee.save();
  return res.status(201).json(revision);
};

const getSalaryRevisionHistory = async (req, res) => {
  const history = await SalaryRevision.find({ companyId: req.user.companyId, employeeId: req.params.employeeId })
    .sort({ effectiveFrom: -1 })
    .lean();
  return res.json(history);
};

module.exports = {
  addVariableComponent,
  grantBonus,
  reviseSalary,
  getSalaryRevisionHistory
};
