const Reimbursement = require("../models/Reimbursement");
const Employee = require("../models/Employee");
const { findEmployeeForUser } = require("../services/accessScope");
const { parseListPagination } = require("../utils/listPagination");

const createReimbursement = async (req, res) => {
  let { employeeId } = req.body;

  if (req.user.role === "Employee") {
    const self = await findEmployeeForUser(req.user.companyId, req.user.userId);
    if (!self) {
      return res.status(403).json({ message: "No employee record for this user" });
    }
    employeeId = self._id.toString();
  } else if (!employeeId) {
    return res.status(400).json({ message: "employeeId is required" });
  }

  const employee = await Employee.findOne({ _id: employeeId, companyId: req.user.companyId }).lean();
  if (!employee) return res.status(404).json({ message: "Employee not found in this tenant" });
  const reimbursement = await Reimbursement.create({ ...req.body, employeeId, companyId: req.user.companyId });
  return res.status(201).json(reimbursement);
};

const updateReimbursementStatus = async (req, res) => {
  const reimbursement = await Reimbursement.findOneAndUpdate(
    { _id: req.params.id, companyId: req.user.companyId },
    { status: req.body.status, remarks: req.body.remarks },
    { new: true }
  );
  if (!reimbursement) return res.status(404).json({ message: "Reimbursement not found" });
  return res.json(reimbursement);
};

const listReimbursements = async (req, res) => {
  if (req.user.role === "Recruiter") {
    return res.status(403).json({ message: "Forbidden" });
  }

  const filter = { companyId: req.user.companyId };
  if (req.user.role === "Employee") {
    const self = await findEmployeeForUser(req.user.companyId, req.user.userId);
    if (!self) {
      return res.json({ page: 1, limit: 20, data: [] });
    }
    filter.employeeId = self._id;
  } else if (req.user.role !== "Admin" && req.user.role !== "HR") {
    return res.status(403).json({ message: "Forbidden" });
  }

  const { page, limit, skip } = parseListPagination(req.query);
  const [data, total] = await Promise.all([
    Reimbursement.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    Reimbursement.countDocuments(filter)
  ]);
  return res.json({ page, limit, total, data });
};

module.exports = {
  createReimbursement,
  updateReimbursementStatus,
  listReimbursements
};
