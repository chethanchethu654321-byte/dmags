const Candidate = require("../models/Candidate");
const Job = require("../models/Job");
const Employee = require("../models/Employee");

/**
 * Unified tenant-scoped search across candidates, jobs, and employees
 * (TOS-015). Replaces the old client-side "first 50 rows" filter with real
 * server-side queries over the whole dataset. Case-insensitive prefix/substring
 * on the key fields, capped per type.
 */
const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const unifiedSearch = async (req, res) => {
  const role = req.user.role;
  const q = String(req.validatedQuery?.q ?? req.query.q ?? "").trim();
  if (q.length < 2) {
    return res.json({ query: q, results: [] });
  }
  const rx = new RegExp(escapeRegex(q), "i");
  const perType = Math.min(Math.max(Number(req.query.limit) || 8, 1), 25);
  const companyId = req.user.companyId;

  const canRecruit = role === "Admin" || role === "HR" || role === "Recruiter";
  const canHr = role === "Admin" || role === "HR";

  const tasks = [];

  if (canRecruit) {
    tasks.push(
      Candidate.find({ companyId, $or: [{ fullName: rx }, { email: rx }, { phone: rx }] })
        .select("fullName email stage jobId")
        .limit(perType)
        .lean()
        .then((rows) =>
          rows.map((r) => ({
            type: "candidate",
            id: r._id,
            label: r.fullName,
            sub: [r.email, r.stage].filter(Boolean).join(" · "),
            href: `/dashboard/recruiter?candidate=${r._id}`
          }))
        )
    );
    tasks.push(
      Job.find({ companyId, $or: [{ title: rx }, { department: rx }] })
        .select("title department status")
        .limit(perType)
        .lean()
        .then((rows) =>
          rows.map((r) => ({
            type: "job",
            id: r._id,
            label: r.title,
            sub: [r.department, r.status].filter(Boolean).join(" · "),
            href: `/dashboard/recruiter#jobs`
          }))
        )
    );
  }

  if (canHr) {
    tasks.push(
      Employee.find({ companyId, $or: [{ employeeCode: rx }, { designation: rx }, { department: rx }] })
        .select("employeeCode designation department userId")
        .populate("userId", "name email")
        .limit(perType)
        .lean()
        .then((rows) =>
          rows.map((r) => ({
            type: "employee",
            id: r._id,
            label: r.userId?.name || r.employeeCode,
            sub: [r.employeeCode, r.designation, r.department].filter(Boolean).join(" · "),
            href: `/dashboard/hr#employee-directory`
          }))
        )
    );
  }

  const grouped = await Promise.all(tasks);
  const results = grouped.flat();
  return res.json({ query: q, count: results.length, results });
};

module.exports = { unifiedSearch };
