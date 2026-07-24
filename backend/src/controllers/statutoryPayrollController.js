const mongoose = require("mongoose");
const PayrollPolicy = require("../models/PayrollPolicy");
const Payslip = require("../models/Payslip");
const Employee = require("../models/Employee");
const PayrollComponent = require("../models/PayrollComponent");
const Bonus = require("../models/Bonus");
const Company = require("../models/Company");
const { computeStatutoryPayroll, resolvePolicy, DEFAULT_POLICY } = require("../services/statutoryPayroll");
const { buildPayslipPdfBuffer } = require("../services/payslipPdf");
const { toCsv } = require("../utils/csv");
const { recordAudit } = require("../services/auditService");
const { parseListPagination } = require("../utils/listPagination");

const loadPolicyDoc = (companyId) => PayrollPolicy.findOne({ companyId }).lean();

const getPolicy = async (req, res) => {
  const doc = await loadPolicyDoc(req.user.companyId);
  // Return the effective (merged-with-defaults) policy so the UI shows real values.
  const effective = resolvePolicy(doc || {});
  return res.json({
    country: doc?.country || "IN",
    derivation: doc?.derivation || { basicPercent: 50, hraPercentOfBasic: 40 },
    policy: effective,
    defaults: DEFAULT_POLICY,
    disclaimer:
      "Statutory defaults (FY2025-26 India) are provided for convenience and are not tax advice. " +
      "Verify all rates, ceilings, Professional Tax slabs, and TDS with a qualified payroll professional."
  });
};

const updatePolicy = async (req, res) => {
  const { pf, esi, professionalTax, tds, derivation, country } = req.body || {};
  const $set = {};
  if (pf) $set.pf = pf;
  if (esi) $set.esi = esi;
  if (professionalTax) $set.professionalTax = professionalTax;
  if (tds) $set.tds = tds;
  if (derivation) $set.derivation = derivation;
  if (country) $set.country = country;

  const doc = await PayrollPolicy.findOneAndUpdate(
    { companyId: req.user.companyId },
    { $set },
    { new: true, upsert: true, setDefaultsOnInsert: true }
  ).lean();

  await recordAudit({
    companyId: req.user.companyId,
    actorUserId: req.user.userId,
    action: "payroll.policy_updated",
    resourceType: "PayrollPolicy",
    resourceId: doc._id,
    metadata: { fields: Object.keys($set) },
    req
  });
  return res.json({ policy: resolvePolicy(doc) });
};

/** Computes (and upserts as Draft) a statutory payslip for an employee/month. */
const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

// Shared core: compute + upsert a Draft statutory payslip for ONE employee.
// Returns { payslip, result }; throws an Error tagged with `httpStatus` for
// business errors (locked cycle, no salary) so both the single-run and the
// batch run-all can reuse it without duplicating the computation.
const computeAndUpsertPayslip = async ({ companyId, employee, month, structure, monthlyCtc, tdsInputs, actorUserId }) => {
  const employeeId = employee._id;

  const existing = await Payslip.findOne({ companyId, employeeId, month }).lean();
  if (existing && existing.locked) {
    const e = new Error("This pay cycle is locked and cannot be re-run.");
    e.httpStatus = 409;
    throw e;
  }

  // When neither a structure nor an explicit CTC is given, fall back to the
  // employee's current monthly salary (kept current by salary revisions).
  let effectiveCtc = monthlyCtc;
  if (!structure && (effectiveCtc == null || effectiveCtc === "")) {
    if (!Number.isFinite(Number(employee.salary)) || Number(employee.salary) <= 0) {
      const e = new Error("No salary structure, CTC, or employee salary is available to run payroll.");
      e.httpStatus = 400;
      throw e;
    }
    effectiveCtc = round2(Number(employee.salary) / 12);
  }

  const policyDoc = await loadPolicyDoc(companyId);
  const result = computeStatutoryPayroll({
    structure,
    monthlyCtc: effectiveCtc,
    policy: policyDoc || {},
    derivation: policyDoc?.derivation,
    tdsInputs: tdsInputs || {}
  });

  // Layer the advanced adjustments (bonus + variable components) on top of the
  // statutory computation. Statutory deductions (PF/ESI/PT/TDS) stay computed on
  // the salary structure; one-off bonuses and variable components are applied to
  // net pay and shown separately on the payslip.
  const [componentSums, bonusAgg] = await Promise.all([
    PayrollComponent.aggregate([
      { $match: { companyId: new mongoose.Types.ObjectId(String(companyId)), employeeId: new mongoose.Types.ObjectId(String(employeeId)), month } },
      { $group: { _id: "$componentType", total: { $sum: "$amount" } } }
    ]),
    Bonus.aggregate([
      { $match: { companyId: new mongoose.Types.ObjectId(String(companyId)), employeeId: new mongoose.Types.ObjectId(String(employeeId)), month } },
      { $group: { _id: null, total: { $sum: "$amount" } } }
    ])
  ]);
  let variableEarnings = 0;
  let variableDeductions = 0;
  componentSums.forEach((r) => {
    if (r._id === "Earning") variableEarnings += Number(r.total) || 0;
    if (r._id === "Deduction") variableDeductions += Number(r.total) || 0;
  });
  const bonusTotal = bonusAgg[0]?.total ? Number(bonusAgg[0].total) : 0;

  const adjustedEarnings = { ...result.earnings, bonus: round2(bonusTotal), variableEarnings: round2(variableEarnings) };
  const adjustedDeductions = {
    ...result.deductions,
    variableDeductions: round2(variableDeductions),
    total: round2(result.deductions.total + variableDeductions)
  };
  const adjustedNet = round2(result.netPay + bonusTotal + variableEarnings - variableDeductions);

  const payslip = await Payslip.findOneAndUpdate(
    { companyId, employeeId, month },
    {
      companyId,
      employeeId,
      month,
      earnings: adjustedEarnings,
      deductions: adjustedDeductions,
      employer: result.employer,
      netPay: adjustedNet,
      ctcMonthly: result.ctcMonthly,
      esiApplicable: result.esiApplicable,
      tdsProjection: result.tdsProjection,
      status: "Draft",
      generatedBy: actorUserId
    },
    { new: true, upsert: true, setDefaultsOnInsert: true }
  );

  return { payslip, result };
};

const runStatutoryPayroll = async (req, res) => {
  const { employeeId, month, structure, monthlyCtc, tdsInputs } = req.body;

  const employee = await Employee.findOne({ _id: employeeId, companyId: req.user.companyId })
    .populate("userId", "name")
    .lean();
  if (!employee) return res.status(404).json({ message: "Employee not found in this tenant" });
  if (employee.status === "Exited") {
    return res.status(409).json({ message: "Cannot run payroll for an offboarded employee" });
  }

  try {
    const { payslip, result } = await computeAndUpsertPayslip({
      companyId: req.user.companyId,
      employee,
      month,
      structure,
      monthlyCtc,
      tdsInputs,
      actorUserId: req.user.userId
    });

    await recordAudit({
      companyId: req.user.companyId,
      actorUserId: req.user.userId,
      action: "payroll.statutory_run",
      resourceType: "Payslip",
      resourceId: payslip._id,
      metadata: { month, netPay: payslip.netPay },
      req
    });

    return res.json({ payslip, disclaimer: result.disclaimer });
  } catch (err) {
    if (err.httpStatus) return res.status(err.httpStatus).json({ message: err.message });
    throw err;
  }
};

// One click for finance: run statutory payroll for EVERY active employee for a
// month (each on their own salary fallback), instead of selecting one at a time.
// Locked cycles and employees with no salary are skipped and reported, so a
// partial re-run never fails the whole batch.
const runStatutoryPayrollAll = async (req, res) => {
  const { month, tdsInputs } = req.body;
  const employees = await Employee.find({ companyId: req.user.companyId, status: "Active" }).select("_id salary").lean();

  const summary = { month, ran: 0, skipped: 0, totalNetPay: 0, errors: [] };
  for (const employee of employees) {
    try {
      const { payslip } = await computeAndUpsertPayslip({
        companyId: req.user.companyId,
        employee,
        month,
        tdsInputs,
        actorUserId: req.user.userId
      });
      summary.ran += 1;
      summary.totalNetPay = round2(summary.totalNetPay + payslip.netPay);
    } catch (err) {
      summary.skipped += 1;
      summary.errors.push({ employeeId: String(employee._id), reason: err.message });
    }
  }

  await recordAudit({
    companyId: req.user.companyId,
    actorUserId: req.user.userId,
    action: "payroll.statutory_run_all",
    resourceType: "Payslip",
    resourceId: String(month),
    metadata: { month, ran: summary.ran, skipped: summary.skipped },
    req
  });

  return res.json(summary);
};

const listPayslips = async (req, res) => {
  const filter = { companyId: req.user.companyId };
  if (req.query.month) filter.month = String(req.query.month);
  if (req.query.employeeId) filter.employeeId = req.query.employeeId;
  const { page, limit, skip } = parseListPagination(req.query);
  const [data, total] = await Promise.all([
    Payslip.find(filter)
      .populate({ path: "employeeId", select: "employeeCode userId", populate: { path: "userId", select: "name" } })
      .sort({ month: -1, createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Payslip.countDocuments(filter)
  ]);
  return res.json({ page, limit, total, data });
};

const finalizePayslip = async (req, res) => {
  const payslip = await Payslip.findOne({ _id: req.params.id, companyId: req.user.companyId });
  if (!payslip) return res.status(404).json({ message: "Payslip not found" });
  payslip.status = "Finalized";
  payslip.locked = true;
  await payslip.save();
  await recordAudit({
    companyId: req.user.companyId,
    actorUserId: req.user.userId,
    action: "payroll.payslip_finalized",
    resourceType: "Payslip",
    resourceId: payslip._id,
    metadata: { month: payslip.month },
    req
  });
  return res.json(payslip);
};

// Marks a finalized payslip as Paid. Replaces the retired basic payroll
// PUT /payroll/:id/paid — the payslip is now the single payroll record.
const markPayslipPaid = async (req, res) => {
  const payslip = await Payslip.findOne({ _id: req.params.id, companyId: req.user.companyId });
  if (!payslip) return res.status(404).json({ message: "Payslip not found" });
  if (payslip.status !== "Finalized") {
    return res.status(409).json({ message: "Finalize the payslip before marking it paid." });
  }
  payslip.status = "Paid";
  await payslip.save();
  await recordAudit({
    companyId: req.user.companyId,
    actorUserId: req.user.userId,
    action: "payroll.payslip_paid",
    resourceType: "Payslip",
    resourceId: payslip._id,
    metadata: { month: payslip.month, netPay: payslip.netPay },
    req
  });
  return res.json(payslip);
};

const downloadPayslipPdf = async (req, res) => {
  const payslip = await Payslip.findOne({ _id: req.params.id, companyId: req.user.companyId })
    .populate({ path: "employeeId", select: "employeeCode userId", populate: { path: "userId", select: "name" } })
    .lean();
  if (!payslip) return res.status(404).json({ message: "Payslip not found" });
  const company = await Company.findById(req.user.companyId).select("name").lean();
  const pdf = await buildPayslipPdfBuffer({
    companyName: company?.name,
    employee: { name: payslip.employeeId?.userId?.name, employeeCode: payslip.employeeId?.employeeCode },
    payslip
  });
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="payslip-${payslip.month}-${payslip._id}.pdf"`);
  return res.send(pdf);
};

// Statutory register CSVs for a month.
const REGISTER_COLUMNS = {
  pf: [
    { header: "Employee Code", get: (r) => r.employeeId?.employeeCode || "" },
    { header: "Name", get: (r) => r.employeeId?.userId?.name || "" },
    { header: "PF Wages", get: (r) => r.earnings?.pfWages ?? "" },
    { header: "Employee PF", get: (r) => r.deductions?.pfEmployee ?? "" },
    { header: "Employer EPF", get: (r) => r.employer?.pfEpf ?? "" },
    { header: "Employer EPS", get: (r) => r.employer?.pfEps ?? "" },
    { header: "EDLI", get: (r) => r.employer?.edli ?? "" },
    { header: "Admin", get: (r) => r.employer?.admin ?? "" }
  ],
  esi: [
    { header: "Employee Code", get: (r) => r.employeeId?.employeeCode || "" },
    { header: "Name", get: (r) => r.employeeId?.userId?.name || "" },
    { header: "Gross", get: (r) => r.earnings?.gross ?? "" },
    { header: "Applicable", get: (r) => (r.esiApplicable ? "Yes" : "No") },
    { header: "Employee ESI", get: (r) => r.deductions?.esiEmployee ?? "" },
    { header: "Employer ESI", get: (r) => r.employer?.esi ?? "" }
  ],
  pt: [
    { header: "Employee Code", get: (r) => r.employeeId?.employeeCode || "" },
    { header: "Name", get: (r) => r.employeeId?.userId?.name || "" },
    { header: "Gross", get: (r) => r.earnings?.gross ?? "" },
    { header: "Professional Tax", get: (r) => r.deductions?.professionalTax ?? "" }
  ],
  tds: [
    { header: "Employee Code", get: (r) => r.employeeId?.employeeCode || "" },
    { header: "Name", get: (r) => r.employeeId?.userId?.name || "" },
    { header: "Monthly TDS", get: (r) => r.deductions?.tds ?? "" },
    { header: "Projected Annual Taxable", get: (r) => r.tdsProjection?.annualTaxable ?? "" },
    { header: "Projected Annual Tax", get: (r) => r.tdsProjection?.annualTax ?? "" }
  ]
};

const downloadRegister = async (req, res) => {
  const type = String(req.params.type || "").toLowerCase();
  const columns = REGISTER_COLUMNS[type];
  if (!columns) {
    return res.status(400).json({ message: `Unknown register. Supported: ${Object.keys(REGISTER_COLUMNS).join(", ")}` });
  }
  const month = String(req.query.month || "");
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
    return res.status(400).json({ message: "A valid month (YYYY-MM) query is required" });
  }

  const rows = await Payslip.find({ companyId: req.user.companyId, month })
    .populate({ path: "employeeId", select: "employeeCode userId", populate: { path: "userId", select: "name" } })
    .lean();
  const csv = toCsv(rows, columns);

  await recordAudit({
    companyId: req.user.companyId,
    actorUserId: req.user.userId,
    action: "payroll.register_exported",
    resourceType: "Register",
    resourceId: `${type}:${month}`,
    metadata: { type, month, rowCount: rows.length },
    req
  });

  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${type}-register-${month}.csv"`);
  return res.send("﻿" + csv);
};

module.exports = {
  getPolicy,
  updatePolicy,
  runStatutoryPayroll,
  runStatutoryPayrollAll,
  listPayslips,
  finalizePayslip,
  markPayslipPaid,
  downloadPayslipPdf,
  downloadRegister
};
