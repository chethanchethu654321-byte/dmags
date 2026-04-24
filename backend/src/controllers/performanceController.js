const OKR = require("../models/OKR");
const AppraisalCycle = require("../models/AppraisalCycle");
const Rating = require("../models/Rating");
const Employee = require("../models/Employee");
const { findEmployeeForUser } = require("../services/accessScope");
const { parseListPagination } = require("../utils/listPagination");

const createOKR = async (req, res) => {
  const employee = await Employee.findOne({ _id: req.body.employeeId, companyId: req.user.companyId }).lean();
  if (!employee) return res.status(404).json({ message: "Employee not found in this tenant" });
  const okr = await OKR.create({ ...req.body, companyId: req.user.companyId });
  return res.status(201).json(okr);
};

const listOKRs = async (req, res) => {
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
    OKR.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    OKR.countDocuments(filter)
  ]);
  return res.json({ page, limit, total, data });
};

const createAppraisalCycle = async (req, res) => {
  const cycle = await AppraisalCycle.create({ ...req.body, companyId: req.user.companyId });
  return res.status(201).json(cycle);
};

const listAppraisalCycles = async (req, res) => {
  if (req.user.role !== "Admin" && req.user.role !== "HR") {
    return res.status(403).json({ message: "Forbidden" });
  }

  const { page, limit, skip } = parseListPagination(req.query);
  const filter = { companyId: req.user.companyId };
  const [data, total] = await Promise.all([
    AppraisalCycle.find(filter).sort({ startDate: -1 }).skip(skip).limit(limit).lean(),
    AppraisalCycle.countDocuments(filter)
  ]);
  return res.json({ page, limit, total, data });
};

const submitRating = async (req, res) => {
  const cycle = await AppraisalCycle.findOne({ _id: req.body.cycleId, companyId: req.user.companyId }).lean();
  if (!cycle) return res.status(404).json({ message: "Appraisal cycle not found" });
  if (cycle.status !== "Active") {
    return res.status(403).json({ message: "Ratings are only allowed when the appraisal cycle is Active" });
  }

  const rating = await Rating.findOneAndUpdate(
    {
      companyId: req.user.companyId,
      cycleId: req.body.cycleId,
      employeeId: req.body.employeeId,
      reviewerId: req.user.userId
    },
    { ...req.body, companyId: req.user.companyId, reviewerId: req.user.userId },
    { new: true, upsert: true, setDefaultsOnInsert: true }
  );
  return res.json(rating);
};

const listRatings = async (req, res) => {
  const { role } = req.user;
  const { cycleId } = req.params;

  if (role === "Recruiter") {
    return res.status(403).json({ message: "Forbidden" });
  }

  const { page, limit, skip } = parseListPagination(req.query);

  if (role === "Employee") {
    const self = await findEmployeeForUser(req.user.companyId, req.user.userId);
    if (!self) {
      return res.json({ page: 1, limit: 20, total: 0, data: [] });
    }
    const filter = {
      companyId: req.user.companyId,
      cycleId,
      employeeId: self._id
    };
    const [data, total] = await Promise.all([
      Rating.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      Rating.countDocuments(filter)
    ]);
    return res.json({ page, limit, total, data });
  }

  if (role !== "Admin" && role !== "HR") {
    return res.status(403).json({ message: "Forbidden" });
  }

  const filter = { companyId: req.user.companyId, cycleId };
  const [data, total] = await Promise.all([
    Rating.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    Rating.countDocuments(filter)
  ]);
  return res.json({ page, limit, total, data });
};

module.exports = {
  createOKR,
  listOKRs,
  createAppraisalCycle,
  listAppraisalCycles,
  submitRating,
  listRatings
};
