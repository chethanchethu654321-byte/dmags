const Payroll = require("../models/Payroll");

// Basic payroll was merged into statutory payroll. The run and mark-paid write
// handlers were retired (run payroll via POST /api/payroll/statutory/run). This
// reader remains so historical basic-payroll records stay available to
// analytics and CSV export.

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

module.exports = { listPayrolls };
