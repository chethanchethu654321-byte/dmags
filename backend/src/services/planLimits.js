const User = require("../models/User");
const Job = require("../models/Job");
const Candidate = require("../models/Candidate");

/**
 * Numeric per-plan ceilings. A missing/0/negative value means "unlimited"
 * so legacy companies without planLimits keep working untouched.
 */
const LIMIT_KINDS = ["users", "jobs", "candidates"];

const COUNTERS = {
  users: (companyId) => User.countDocuments({ companyId }),
  jobs: (companyId) => Job.countDocuments({ companyId }),
  candidates: (companyId) => Candidate.countDocuments({ companyId })
};

const getEffectiveLimit = (company, kind) => {
  const raw = company && company.planLimits ? Number(company.planLimits[kind]) : 0;
  return Number.isFinite(raw) && raw > 0 ? raw : null; // null = unlimited
};

/**
 * Returns { allowed, limit, current, remaining } for adding `incrementBy`
 * records of `kind` to the tenant.
 */
const checkCapacity = async (company, kind, incrementBy = 1) => {
  if (!COUNTERS[kind]) {
    throw new Error(`Unknown plan limit kind: ${kind}`);
  }
  const limit = getEffectiveLimit(company, kind);
  if (limit === null) {
    return { allowed: true, limit: null, current: null, remaining: null };
  }
  const current = await COUNTERS[kind](company._id || company.id);
  const remaining = Math.max(0, limit - current);
  return {
    allowed: current + incrementBy <= limit,
    limit,
    current,
    remaining
  };
};

const limitReachedPayload = (kind, capacity) => ({
  code: "PLAN_LIMIT_REACHED",
  message: `Your plan allows up to ${capacity.limit} ${kind} (currently ${capacity.current}). Upgrade your plan under Billing to add more.`,
  kind,
  limit: capacity.limit,
  current: capacity.current
});

/** Current usage vs limits for the tenant (for the billing UI and ops). */
const getUsageSummary = async (company) => {
  const summary = {};
  for (const kind of LIMIT_KINDS) {
    const limit = getEffectiveLimit(company, kind);
    const current = await COUNTERS[kind](company._id || company.id);
    summary[kind] = { current, limit };
  }
  return summary;
};

module.exports = { LIMIT_KINDS, checkCapacity, limitReachedPayload, getUsageSummary, getEffectiveLimit };
