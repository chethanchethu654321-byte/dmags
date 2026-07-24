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

/**
 * Marks attendance for many employees on one date in a single request (TOS-017).
 * Employees not in this tenant are skipped and reported.
 */
const bulkMarkAttendance = async (req, res) => {
  const { date, entries } = req.body;
  const normalizedDate = normalizeDate(date);
  if (!normalizedDate) return res.status(400).json({ message: "Invalid date value" });

  const ids = entries.map((e) => e.employeeId);
  const owned = await Employee.find({ _id: { $in: ids }, companyId: req.user.companyId }).select("_id").lean();
  const ownedSet = new Set(owned.map((e) => String(e._id)));

  const result = { marked: 0, skipped: 0, errors: [] };
  // One bulkWrite instead of a findOneAndUpdate per employee: bulk marking a whole
  // company (hundreds of rows daily) is now a single round-trip, not N sequential
  // ones (PERF-P5-001). The {companyId, employeeId, date} unique index backs the
  // upsert identity.
  const ops = [];
  for (const entry of entries) {
    if (!ownedSet.has(String(entry.employeeId))) {
      result.skipped += 1;
      result.errors.push({ employeeId: entry.employeeId, reason: "Not in tenant" });
      continue;
    }
    ops.push({
      updateOne: {
        filter: { companyId: req.user.companyId, employeeId: entry.employeeId, date: normalizedDate },
        update: {
          $set: {
            status: entry.status || "Present",
            checkIn: entry.checkIn,
            checkOut: entry.checkOut,
            date: normalizedDate
          }
        },
        upsert: true
      }
    });
  }
  if (ops.length) await Attendance.bulkWrite(ops, { ordered: false });
  result.marked = ops.length;
  return res.json(result);
};

module.exports = {
  markAttendance,
  bulkMarkAttendance,
  getAttendance
};
