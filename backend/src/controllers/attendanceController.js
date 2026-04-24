const Attendance = require("../models/Attendance");
const Employee = require("../models/Employee");

const normalizeDate = (value) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
};

const markAttendance = async (req, res) => {
  const { employeeId, date, status, checkIn, checkOut } = req.body;
  if (!employeeId || !date) {
    return res.status(400).json({ message: "employeeId and date are required" });
  }

  const employee = await Employee.findOne({ _id: employeeId, companyId: req.user.companyId }).select("_id").lean();
  if (!employee) return res.status(404).json({ message: "Employee not found in this tenant" });

  const normalizedDate = normalizeDate(date);
  if (!normalizedDate) return res.status(400).json({ message: "Invalid date value" });

  const attendance = await Attendance.findOneAndUpdate(
    { companyId: req.user.companyId, employeeId, date: normalizedDate },
    { status, checkIn, checkOut, date: normalizedDate },
    { new: true, upsert: true, setDefaultsOnInsert: true }
  );
  return res.json(attendance);
};

const getAttendance = async (req, res) => {
  const employee = await Employee.findOne({
    _id: req.params.employeeId,
    companyId: req.user.companyId
  })
    .select("_id")
    .lean();
  if (!employee) return res.status(404).json({ message: "Employee not found in this tenant" });
  if (req.user.role === "Employee") {
    const selfEmployee = await Employee.findOne({
      _id: req.params.employeeId,
      companyId: req.user.companyId,
      userId: req.user.userId
    })
      .select("_id")
      .lean();
    if (!selfEmployee) return res.status(403).json({ message: "Employees can view only their attendance" });
  }

  const page = Math.max(Number(req.query.page) || 1, 1);
  const limit = Math.min(Math.max(Number(req.query.limit) || 20, 1), 100);
  const skip = (page - 1) * limit;

  const records = await Attendance.find({ companyId: req.user.companyId, employeeId: req.params.employeeId })
    .sort({ date: -1 })
    .skip(skip)
    .limit(limit)
    .lean();
  return res.json({ page, limit, data: records });
};

module.exports = {
  markAttendance,
  getAttendance
};
