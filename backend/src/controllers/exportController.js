const Employee = require("../models/Employee");
const Candidate = require("../models/Candidate");
const Payroll = require("../models/Payroll");
const Leave = require("../models/Leave");
const Attendance = require("../models/Attendance");
const { toCsv } = require("../utils/csv");
const { recordAudit } = require("../services/auditService");

const EXPORT_CAP = 50000; // hard row cap per export to protect the API

/**
 * Entity registry: how to fetch rows and shape columns for each export.
 * Every query is tenant-scoped; user names come via populate where relevant.
 */
const EXPORTS = {
  employees: {
    fetch: (companyId) =>
      Employee.find({ companyId }).populate("userId", "name email role").sort({ createdAt: 1 }).limit(EXPORT_CAP).lean(),
    columns: [
      { key: "employeeCode", header: "Employee Code" },
      { header: "Name", get: (r) => r.userId?.name || "" },
      { header: "Email", get: (r) => r.userId?.email || "" },
      { header: "Role", get: (r) => r.userId?.role || "" },
      { key: "designation", header: "Designation" },
      { key: "department", header: "Department" },
      { key: "employmentType", header: "Employment Type" },
      { header: "Join Date", get: (r) => (r.joinDate ? new Date(r.joinDate).toISOString().slice(0, 10) : "") },
      { key: "salary", header: "Salary" }
    ]
  },
  candidates: {
    fetch: (companyId) =>
      Candidate.find({ companyId }).populate("jobId", "title").sort({ createdAt: 1 }).limit(EXPORT_CAP).lean(),
    columns: [
      { key: "fullName", header: "Full Name" },
      { key: "email", header: "Email" },
      { key: "phone", header: "Phone" },
      { header: "Job", get: (r) => r.jobId?.title || "" },
      { key: "status", header: "Status" },
      { key: "experienceYears", header: "Experience (years)" },
      { header: "Skills", get: (r) => (Array.isArray(r.skills) ? r.skills.join("; ") : "") },
      { key: "aiScore", header: "Fit Score" },
      { header: "Added", get: (r) => r.createdAt }
    ]
  },
  payroll: {
    fetch: (companyId) =>
      Payroll.find({ companyId })
        .populate({ path: "employeeId", select: "employeeCode userId", populate: { path: "userId", select: "name" } })
        .sort({ month: 1 })
        .limit(EXPORT_CAP)
        .lean(),
    columns: [
      { key: "month", header: "Month" },
      { header: "Employee Code", get: (r) => r.employeeId?.employeeCode || "" },
      { header: "Employee Name", get: (r) => r.employeeId?.userId?.name || "" },
      { key: "baseSalary", header: "Base Salary" },
      { key: "bonus", header: "Manual Bonus" },
      { header: "Bonus Records", get: (r) => r.breakdown?.bonusFromRecords ?? "" },
      { header: "Component Earnings", get: (r) => r.breakdown?.componentEarnings ?? "" },
      { key: "deductions", header: "Manual Deductions" },
      { header: "Component Deductions", get: (r) => r.breakdown?.componentDeductions ?? "" },
      { key: "netPay", header: "Net Pay" },
      { key: "status", header: "Status" }
    ]
  },
  leaves: {
    fetch: (companyId) =>
      Leave.find({ companyId })
        .populate({ path: "employeeId", select: "employeeCode userId", populate: { path: "userId", select: "name" } })
        .sort({ createdAt: 1 })
        .limit(EXPORT_CAP)
        .lean(),
    columns: [
      { header: "Employee Code", get: (r) => r.employeeId?.employeeCode || "" },
      { header: "Employee Name", get: (r) => r.employeeId?.userId?.name || "" },
      { key: "leaveType", header: "Type" },
      { header: "From", get: (r) => (r.fromDate ? new Date(r.fromDate).toISOString().slice(0, 10) : "") },
      { header: "To", get: (r) => (r.toDate ? new Date(r.toDate).toISOString().slice(0, 10) : "") },
      { key: "days", header: "Days" },
      { key: "status", header: "Status" },
      { key: "reason", header: "Reason" }
    ]
  },
  attendance: {
    fetch: (companyId) =>
      Attendance.find({ companyId })
        .populate({ path: "employeeId", select: "employeeCode userId", populate: { path: "userId", select: "name" } })
        .sort({ date: 1 })
        .limit(EXPORT_CAP)
        .lean(),
    columns: [
      { header: "Employee Code", get: (r) => r.employeeId?.employeeCode || "" },
      { header: "Employee Name", get: (r) => r.employeeId?.userId?.name || "" },
      { header: "Date", get: (r) => (r.date ? new Date(r.date).toISOString().slice(0, 10) : "") },
      { key: "status", header: "Status" }
    ]
  }
};

const exportEntityCsv = async (req, res) => {
  const entity = String(req.params.entity || "").toLowerCase();
  const spec = EXPORTS[entity];
  if (!spec) {
    return res.status(400).json({
      message: `Unknown export entity. Supported: ${Object.keys(EXPORTS).join(", ")}`
    });
  }

  const rows = await spec.fetch(req.user.companyId);
  const csv = toCsv(rows, spec.columns);

  await recordAudit({
    companyId: req.user.companyId,
    actorUserId: req.user.userId,
    action: "company.data_exported",
    resourceType: "Export",
    resourceId: entity,
    metadata: { entity, rowCount: rows.length },
    req
  });

  const date = new Date().toISOString().slice(0, 10);
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="talentos-${entity}-${date}.csv"`);
  return res.send("﻿" + csv); // BOM so Excel opens UTF-8 correctly
};

module.exports = { exportEntityCsv, EXPORT_ENTITIES: Object.keys(EXPORTS) };
