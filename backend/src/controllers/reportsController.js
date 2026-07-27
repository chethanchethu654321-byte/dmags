const mongoose = require("mongoose");
const Candidate = require("../models/Candidate");
const OfferLetter = require("../models/OfferLetter");
const Employee = require("../models/Employee");
const PipelineEntry = require("../models/PipelineEntry");
const { toCsv } = require("../utils/csv");

const oid = (id) => new mongoose.Types.ObjectId(id);
const round1 = (n) => Math.round((Number(n) || 0) * 10) / 10;
const pct = (num, den) => (den ? Math.round((num / den) * 1000) / 10 : 0);

const sendReport = (res, req, name, columns, rows, meta = {}) => {
  if (String(req.query.format || "").toLowerCase() === "csv") {
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${name}.csv"`);
    return res.send("﻿" + toCsv(rows, columns));
  }
  return res.json({ report: name, ...meta, rows });
};

const PIPELINE_STAGES = ["Applied", "Screening", "Interview", "Offer", "Hired", "Rejected"];

/** Candidate counts per stage + top-of-funnel conversion to Hired. */
const recruitmentFunnel = async (req, res) => {
  const companyId = oid(req.user.companyId);
  const byStage = await Candidate.aggregate([
    { $match: { companyId } },
    { $group: { _id: "$stage", count: { $sum: 1 } } }
  ]);
  const counts = Object.fromEntries(PIPELINE_STAGES.map((s) => [s, 0]));
  let total = 0;
  byStage.forEach((r) => {
    counts[r._id] = r.count;
    total += r.count;
  });
  const hired = counts.Hired;
  const rows = PIPELINE_STAGES.map((stage) => ({
    stage,
    count: counts[stage],
    pctOfTotal: pct(counts[stage], total)
  }));
  return sendReport(res, req, "recruitment-funnel", [
    { key: "stage", header: "Stage" },
    { key: "count", header: "Candidates" },
    { key: "pctOfTotal", header: "% of total" }
  ], rows, { total, hired, applyToHireRate: pct(hired, total) });
};

/** Offer counts by status + acceptance rate. */
const offerReport = async (req, res) => {
  const companyId = oid(req.user.companyId);
  const byStatus = await OfferLetter.aggregate([
    { $match: { companyId } },
    { $group: { _id: "$status", count: { $sum: 1 } } }
  ]);
  const counts = { Draft: 0, Sent: 0, Accepted: 0, Declined: 0 };
  byStatus.forEach((r) => {
    counts[r._id] = r.count;
  });
  const decided = counts.Accepted + counts.Declined;
  const rows = Object.entries(counts).map(([status, count]) => ({ status, count }));
  return sendReport(res, req, "offer-report", [
    { key: "status", header: "Status" },
    { key: "count", header: "Count" }
  ], rows, { acceptanceRate: pct(counts.Accepted, decided), decided });
};

/** Active vs exited headcount, and exits broken down by type. */
const attritionReport = async (req, res) => {
  const companyId = oid(req.user.companyId);
  const [active, exited] = await Promise.all([
    Employee.countDocuments({ companyId, status: { $ne: "Exited" } }),
    Employee.countDocuments({ companyId, status: "Exited" })
  ]);
  const byType = await Employee.aggregate([
    { $match: { companyId, status: "Exited" } },
    { $group: { _id: "$exitType", count: { $sum: 1 } } }
  ]);
  const rows = byType.map((r) => ({ exitType: r._id || "Unspecified", count: r.count }));
  const totalEver = active + exited;
  return sendReport(res, req, "attrition-report", [
    { key: "exitType", header: "Exit Type" },
    { key: "count", header: "Count" }
  ], rows, { active, exited, attritionRate: pct(exited, totalEver) });
};

/** Headcount by department and by employment type (active only). */
const headcountReport = async (req, res) => {
  const companyId = oid(req.user.companyId);
  const match = { companyId, status: { $ne: "Exited" } };
  const [byDept, byType, total] = await Promise.all([
    Employee.aggregate([{ $match: match }, { $group: { _id: "$department", count: { $sum: 1 } } }, { $sort: { count: -1 } }]),
    Employee.aggregate([{ $match: match }, { $group: { _id: "$employmentType", count: { $sum: 1 } } }]),
    Employee.countDocuments(match)
  ]);
  const rows = byDept.map((r) => ({ department: r._id || "Unassigned", count: r.count }));
  const byEmploymentType = Object.fromEntries(byType.map((r) => [r._id || "Unspecified", r.count]));
  return sendReport(res, req, "headcount-report", [
    { key: "department", header: "Department" },
    { key: "count", header: "Headcount" }
  ], rows, { total, byEmploymentType });
};

/**
 * Recruiting/HR metrics summary: average time-to-hire (candidate created →
 * first "Hired" pipeline move), offer acceptance rate, attrition rate.
 */
const metricsSummary = async (req, res) => {
  const companyId = oid(req.user.companyId);

  // Time-to-hire from the pipeline log (toStage = "Hired").
  const hires = await PipelineEntry.aggregate([
    { $match: { companyId, toStage: "Hired" } },
    { $lookup: { from: "candidates", localField: "candidateId", foreignField: "_id", as: "cand" } },
    { $unwind: "$cand" },
    { $project: { days: { $divide: [{ $subtract: ["$createdAt", "$cand.createdAt"] }, 1000 * 60 * 60 * 24] } } }
  ]);
  const avgTimeToHire = hires.length ? round1(hires.reduce((s, h) => s + h.days, 0) / hires.length) : null;

  const [offers, active, exited] = await Promise.all([
    OfferLetter.aggregate([{ $match: { companyId } }, { $group: { _id: "$status", count: { $sum: 1 } } }]),
    Employee.countDocuments({ companyId, status: { $ne: "Exited" } }),
    Employee.countDocuments({ companyId, status: "Exited" })
  ]);
  const oc = { Accepted: 0, Declined: 0 };
  offers.forEach((r) => {
    if (r._id in oc) oc[r._id] = r.count;
  });

  const summary = {
    avgTimeToHireDays: avgTimeToHire,
    hiresCounted: hires.length,
    offerAcceptanceRate: pct(oc.Accepted, oc.Accepted + oc.Declined),
    attritionRate: pct(exited, active + exited),
    activeHeadcount: active,
    exitedCount: exited
  };

  // This report bypassed sendReport(), so ?format=csv was silently ignored here
  // while every other report honoured it (P1-001). Metrics is a single summary
  // rather than a row set, so it exports as Metric/Value pairs. The JSON shape
  // is deliberately left flat — the reports dashboard reads these keys directly.
  if (String(req.query.format || "").toLowerCase() === "csv") {
    const rows = [
      { metric: "Average time to hire (days)", value: avgTimeToHire == null ? "" : avgTimeToHire },
      { metric: "Hires counted", value: summary.hiresCounted },
      { metric: "Offer acceptance rate (%)", value: summary.offerAcceptanceRate },
      { metric: "Attrition rate (%)", value: summary.attritionRate },
      { metric: "Active headcount", value: summary.activeHeadcount },
      { metric: "Exited employees", value: summary.exitedCount }
    ];
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="metrics-summary.csv"');
    return res.send("﻿" + toCsv(rows, [{ key: "metric", header: "Metric" }, { key: "value", header: "Value" }]));
  }

  return res.json(summary);
};

/**
 * Per-recruiter performance, attributed via Candidate.sourcedBy: candidates
 * sourced, active pipeline, offers (letters for their candidates), hires, and
 * conversion. Admin/HR Manager see every recruiter; a Recruiter sees only their
 * own row (self-view). Legacy candidates without a sourcing recruiter (null)
 * are excluded from attribution.
 */
const recruiterPerformance = async (req, res) => {
  const companyId = oid(req.user.companyId);

  const match = { companyId, sourcedBy: { $ne: null } };
  if (req.user.role === "Recruiter") match.sourcedBy = oid(req.user.userId);

  const [byRecruiter, offersByRecruiter] = await Promise.all([
    Candidate.aggregate([
      { $match: match },
      {
        $group: {
          _id: "$sourcedBy",
          candidatesAdded: { $sum: 1 },
          activePipeline: { $sum: { $cond: [{ $in: ["$stage", ["Applied", "Screening", "Interview"]] }, 1, 0] } },
          hired: { $sum: { $cond: [{ $eq: ["$stage", "Hired"] }, 1, 0] } }
        }
      },
      { $lookup: { from: "users", localField: "_id", foreignField: "_id", as: "recruiter" } },
      { $unwind: "$recruiter" },
      { $project: { candidatesAdded: 1, activePipeline: 1, hired: 1, recruiterName: "$recruiter.name" } },
      { $sort: { candidatesAdded: -1 } }
    ]),
    Candidate.aggregate([
      { $match: match },
      { $lookup: { from: "offerletters", localField: "_id", foreignField: "candidateId", as: "offers" } },
      { $group: { _id: "$sourcedBy", offers: { $sum: { $size: "$offers" } } } }
    ])
  ]);

  const offersMap = new Map(offersByRecruiter.map((o) => [String(o._id), o.offers]));
  const rows = byRecruiter.map((r) => ({
    recruiterId: String(r._id),
    recruiterName: r.recruiterName,
    candidatesAdded: r.candidatesAdded,
    activePipeline: r.activePipeline,
    offers: offersMap.get(String(r._id)) || 0,
    hired: r.hired,
    conversionRate: pct(r.hired, r.candidatesAdded)
  }));

  return sendReport(
    res,
    req,
    "recruiter-performance",
    [
      { key: "recruiterName", header: "Recruiter" },
      { key: "candidatesAdded", header: "Candidates Added" },
      { key: "activePipeline", header: "Active Pipeline" },
      { key: "offers", header: "Offers" },
      { key: "hired", header: "Hired" },
      { key: "conversionRate", header: "Conversion %" }
    ],
    rows,
    { scope: req.user.role === "Recruiter" ? "self" : "all" }
  );
};

module.exports = { recruitmentFunnel, offerReport, attritionReport, headcountReport, metricsSummary, recruiterPerformance };
