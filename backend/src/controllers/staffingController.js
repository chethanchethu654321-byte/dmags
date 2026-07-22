const Client = require("../models/Client");
const Vendor = require("../models/Vendor");
const Placement = require("../models/Placement");
const Submission = require("../models/Submission");
const Timesheet = require("../models/Timesheet");
const ClientInvoice = require("../models/ClientInvoice");
const Employee = require("../models/Employee");
const { recordAudit } = require("../services/auditService");
const { parseListPagination } = require("../utils/listPagination");

const CONSULTANT_TYPES = ["C2H", "Contract", "Consultant"];
const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

const ownedClient = (companyId, id) => Client.findOne({ _id: id, companyId }).select("_id").lean();
const ownedEmployee = (companyId, id) => Employee.findOne({ _id: id, companyId }).select("_id").lean();

// ---- Clients ----
const createClient = async (req, res) => {
  const client = await Client.create({ ...req.body, companyId: req.user.companyId });
  return res.status(201).json(client);
};
const listClients = async (req, res) => {
  const { page, limit, skip } = parseListPagination(req.query);
  const filter = { companyId: req.user.companyId };
  if (req.query.status) filter.status = req.query.status;
  const [data, total] = await Promise.all([
    Client.find(filter).sort({ name: 1 }).skip(skip).limit(limit).lean(),
    Client.countDocuments(filter)
  ]);
  return res.json({ page, limit, total, data });
};
const updateClient = async (req, res) => {
  const client = await Client.findOneAndUpdate(
    { _id: req.params.id, companyId: req.user.companyId },
    req.body,
    { new: true }
  );
  if (!client) return res.status(404).json({ message: "Client not found" });
  return res.json(client);
};

// ---- Vendors ----
const createVendor = async (req, res) => {
  const vendor = await Vendor.create({ ...req.body, companyId: req.user.companyId });
  return res.status(201).json(vendor);
};
const listVendors = async (req, res) => {
  const { page, limit, skip } = parseListPagination(req.query);
  const filter = { companyId: req.user.companyId };
  const [data, total] = await Promise.all([
    Vendor.find(filter).sort({ name: 1 }).skip(skip).limit(limit).lean(),
    Vendor.countDocuments(filter)
  ]);
  return res.json({ page, limit, total, data });
};

// ---- Placements ----
const createPlacement = async (req, res) => {
  const { employeeId, clientId } = req.body;
  if (!(await ownedEmployee(req.user.companyId, employeeId))) {
    return res.status(404).json({ message: "Consultant (employee) not found in this tenant" });
  }
  if (!(await ownedClient(req.user.companyId, clientId))) {
    return res.status(404).json({ message: "Client not found in this tenant" });
  }
  const placement = await Placement.create({ ...req.body, companyId: req.user.companyId });
  await recordAudit({
    companyId: req.user.companyId,
    actorUserId: req.user.userId,
    action: "staffing.placement_created",
    resourceType: "Placement",
    resourceId: placement._id,
    metadata: { clientId, billRate: placement.billRate, payRate: placement.payRate },
    req
  });
  return res.status(201).json(placement.toJSON());
};

const listPlacements = async (req, res) => {
  const { page, limit, skip } = parseListPagination(req.query);
  const filter = { companyId: req.user.companyId };
  if (req.query.status) filter.status = req.query.status;
  if (req.query.clientId) filter.clientId = req.query.clientId;
  const [rows, total] = await Promise.all([
    Placement.find(filter)
      .populate("clientId", "name")
      .populate({ path: "employeeId", select: "employeeCode userId", populate: { path: "userId", select: "name" } })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Placement.countDocuments(filter)
  ]);
  // Virtuals aren't computed by .lean(); attach margin explicitly.
  const data = rows.map((p) => ({
    ...p,
    margin: round2(p.billRate - p.payRate),
    marginPercent: p.billRate ? Math.round(((p.billRate - p.payRate) / p.billRate) * 1000) / 10 : 0
  }));
  return res.json({ page, limit, total, data });
};

const updatePlacementStatus = async (req, res) => {
  const { status, endDate } = req.body;
  const placement = await Placement.findOne({ _id: req.params.id, companyId: req.user.companyId });
  if (!placement) return res.status(404).json({ message: "Placement not found" });
  placement.status = status;
  if (status === "Ended") placement.endDate = endDate ? new Date(endDate) : new Date();
  if (status === "Converted") placement.c2hConvertedDate = new Date();
  await placement.save();
  await recordAudit({
    companyId: req.user.companyId,
    actorUserId: req.user.userId,
    action: "staffing.placement_status",
    resourceType: "Placement",
    resourceId: placement._id,
    metadata: { status },
    req
  });
  return res.json(placement.toJSON());
};

/** Consultants (C2H/Contract/Consultant, Active) with no Active placement. */
const listBench = async (req, res) => {
  const activePlacements = await Placement.find({ companyId: req.user.companyId, status: "Active" })
    .select("employeeId")
    .lean();
  const deployed = new Set(activePlacements.map((p) => String(p.employeeId)));
  const consultants = await Employee.find({
    companyId: req.user.companyId,
    status: { $ne: "Exited" },
    employmentType: { $in: CONSULTANT_TYPES }
  })
    .populate("userId", "name email")
    .select("employeeCode designation employmentType userId")
    .lean();
  const bench = consultants.filter((c) => !deployed.has(String(c._id)));
  return res.json({ count: bench.length, data: bench });
};

/** Aggregate staffing margin across active placements. */
const getMarginSummary = async (req, res) => {
  const active = await Placement.find({ companyId: req.user.companyId, status: "Active" })
    .populate("clientId", "name")
    .lean();
  let totalBill = 0;
  let totalPay = 0;
  const byClient = {};
  for (const p of active) {
    totalBill += p.billRate;
    totalPay += p.payRate;
    const key = p.clientId?.name || "Unknown";
    byClient[key] = round2((byClient[key] || 0) + (p.billRate - p.payRate));
  }
  const deployed = new Set(active.map((p) => String(p.employeeId)));
  const consultants = await Employee.find({
    companyId: req.user.companyId,
    status: { $ne: "Exited" },
    employmentType: { $in: CONSULTANT_TYPES }
  })
    .select("_id")
    .lean();
  const benchCount = consultants.filter((c) => !deployed.has(String(c._id))).length;

  return res.json({
    activePlacements: active.length,
    benchCount,
    totalBillRate: round2(totalBill),
    totalPayRate: round2(totalPay),
    totalMargin: round2(totalBill - totalPay),
    marginByClient: byClient
  });
};

// ---- Submissions ----
const createSubmission = async (req, res) => {
  const { clientId } = req.body;
  if (!(await ownedClient(req.user.companyId, clientId))) {
    return res.status(404).json({ message: "Client not found in this tenant" });
  }
  const submission = await Submission.create({ ...req.body, companyId: req.user.companyId });
  return res.status(201).json(submission);
};
const listSubmissions = async (req, res) => {
  const { page, limit, skip } = parseListPagination(req.query);
  const filter = { companyId: req.user.companyId };
  if (req.query.clientId) filter.clientId = req.query.clientId;
  if (req.query.status) filter.status = req.query.status;
  const [data, total] = await Promise.all([
    Submission.find(filter).populate("clientId", "name").sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    Submission.countDocuments(filter)
  ]);
  return res.json({ page, limit, total, data });
};
const updateSubmissionStatus = async (req, res) => {
  const submission = await Submission.findOneAndUpdate(
    { _id: req.params.id, companyId: req.user.companyId },
    { status: req.body.status },
    { new: true }
  );
  if (!submission) return res.status(404).json({ message: "Submission not found" });
  return res.json(submission);
};

// ---- Timesheets ----
const createTimesheet = async (req, res) => {
  const placement = await Placement.findOne({ _id: req.body.placementId, companyId: req.user.companyId }).select("_id").lean();
  if (!placement) return res.status(404).json({ message: "Placement not found in this tenant" });
  const timesheet = await Timesheet.create({ ...req.body, companyId: req.user.companyId });
  return res.status(201).json(timesheet);
};
const listTimesheets = async (req, res) => {
  const { page, limit, skip } = parseListPagination(req.query);
  const filter = { companyId: req.user.companyId };
  if (req.query.placementId) filter.placementId = req.query.placementId;
  if (req.query.status) filter.status = req.query.status;
  const [data, total] = await Promise.all([
    Timesheet.find(filter).sort({ periodStart: -1 }).skip(skip).limit(limit).lean(),
    Timesheet.countDocuments(filter)
  ]);
  return res.json({ page, limit, total, data });
};
const updateTimesheetStatus = async (req, res) => {
  const timesheet = await Timesheet.findOne({ _id: req.params.id, companyId: req.user.companyId });
  if (!timesheet) return res.status(404).json({ message: "Timesheet not found" });
  timesheet.status = req.body.status;
  if (req.body.status === "Approved") timesheet.approvedBy = req.user.userId;
  await timesheet.save();
  return res.json(timesheet);
};

// ---- Client invoicing ----
const generateInvoiceFromTimesheet = async (req, res) => {
  const timesheet = await Timesheet.findOne({ _id: req.params.timesheetId, companyId: req.user.companyId });
  if (!timesheet) return res.status(404).json({ message: "Timesheet not found" });
  if (timesheet.status !== "Approved") {
    return res.status(409).json({ message: "Only approved timesheets can be invoiced" });
  }
  if (timesheet.invoicedAt) {
    return res.status(409).json({ message: "This timesheet has already been invoiced" });
  }
  const placement = await Placement.findOne({ _id: timesheet.placementId, companyId: req.user.companyId }).lean();
  if (!placement) return res.status(404).json({ message: "Placement not found" });

  const amount = round2(timesheet.hours * placement.billRate);
  const marginAmount = round2(timesheet.hours * (placement.billRate - placement.payRate));
  const count = await ClientInvoice.countDocuments({ companyId: req.user.companyId });
  const number = `CINV-${String(count + 1).padStart(5, "0")}`;

  let invoice;
  try {
    invoice = await ClientInvoice.create({
      companyId: req.user.companyId,
      clientId: placement.clientId,
      placementId: placement._id,
      timesheetId: timesheet._id,
      number,
      periodStart: timesheet.periodStart,
      periodEnd: timesheet.periodEnd,
      hours: timesheet.hours,
      billRate: placement.billRate,
      payRate: placement.payRate,
      amount,
      marginAmount,
      currency: placement.currency
    });
  } catch (e) {
    if (e && e.code === 11000) return res.status(409).json({ message: "This timesheet has already been invoiced" });
    throw e;
  }
  timesheet.invoicedAt = new Date();
  await timesheet.save();

  await recordAudit({
    companyId: req.user.companyId,
    actorUserId: req.user.userId,
    action: "staffing.client_invoiced",
    resourceType: "ClientInvoice",
    resourceId: invoice._id,
    metadata: { amount, marginAmount, number },
    req
  });
  return res.status(201).json(invoice);
};

const listInvoices = async (req, res) => {
  const { page, limit, skip } = parseListPagination(req.query);
  const filter = { companyId: req.user.companyId };
  if (req.query.status) filter.status = req.query.status;
  const [data, total] = await Promise.all([
    ClientInvoice.find(filter).populate("clientId", "name").sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    ClientInvoice.countDocuments(filter)
  ]);
  return res.json({ page, limit, total, data });
};
const updateInvoiceStatus = async (req, res) => {
  const invoice = await ClientInvoice.findOneAndUpdate(
    { _id: req.params.id, companyId: req.user.companyId },
    { status: req.body.status },
    { new: true }
  );
  if (!invoice) return res.status(404).json({ message: "Invoice not found" });
  return res.json(invoice);
};

module.exports = {
  createClient,
  listClients,
  updateClient,
  createVendor,
  listVendors,
  createPlacement,
  listPlacements,
  updatePlacementStatus,
  listBench,
  getMarginSummary,
  createSubmission,
  listSubmissions,
  updateSubmissionStatus,
  createTimesheet,
  listTimesheets,
  updateTimesheetStatus,
  generateInvoiceFromTimesheet,
  listInvoices,
  updateInvoiceStatus
};
