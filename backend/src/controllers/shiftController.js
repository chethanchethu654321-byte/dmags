const Shift = require("../models/Shift");
const Employee = require("../models/Employee");
const { findEmployeeForUser } = require("../services/accessScope");
const { parseListPagination } = require("../utils/listPagination");

const assignShift = async (req, res) => {
  const { employeeId } = req.body;
  const employee = await Employee.findOne({ _id: employeeId, companyId: req.user.companyId }).lean();
  if (!employee) return res.status(404).json({ message: "Employee not found in this tenant" });
  const shift = await Shift.findOneAndUpdate(
    { companyId: req.user.companyId, employeeId, shiftDate: req.body.shiftDate },
    { ...req.body, companyId: req.user.companyId },
    { new: true, upsert: true, setDefaultsOnInsert: true }
  );
  return res.json(shift);
};

const listShifts = async (req, res) => {
  if (req.user.role === "Recruiter") {
    return res.status(403).json({ message: "Forbidden" });
  }

  const filter = { companyId: req.user.companyId };
  if (req.user.role === "Employee") {
    const self = await findEmployeeForUser(req.user.companyId, req.user.userId);
    if (!self) {
      return res.json({ page: 1, limit: 20, total: 0, data: [] });
    }
    filter.employeeId = self._id;
  } else if (req.user.role !== "Admin" && req.user.role !== "HR") {
    return res.status(403).json({ message: "Forbidden" });
  }

  const { page, limit, skip } = parseListPagination(req.query);
  const [data, total] = await Promise.all([
    Shift.find(filter).sort({ shiftDate: 1 }).skip(skip).limit(limit).lean(),
    Shift.countDocuments(filter)
  ]);
  return res.json({ page, limit, total, data });
};

module.exports = {
  assignShift,
  listShifts
};
