const User = require("../models/User");
const Job = require("../models/Job");
const Candidate = require("../models/Candidate");
const Company = require("../models/Company");

/**
 * Numeric per-plan ceilings. A missing/0/negative value means "unlimited"
 * so legacy companies without planLimits keep working untouched.
 */
const LIMIT_KINDS = ["users", "jobs", "candidates"];

const COUNTERS = {
  // Disabled (offboarded) users do not occupy a paid seat.
  users: (companyId) => User.countDocuments({ companyId, disabledAt: null }),
  jobs: (companyId) => Job.countDocuments({ companyId }),
  candidates: (companyId) => Candidate.countDocuments({ companyId })
};

const getEffectiveLimit = (company, kind) => {
  const raw = company && company.planLimits ? Number(company.planLimits[kind]) : 0;
  return Number.isFinite(raw) && raw > 0 ? raw : null; // null = unlimited
};

/**
 * Lazily seeds company.usage.<kind> from the real record count when it is
 * missing. The init writes the same base value regardless of concurrency, so
 * a race here is benign; the subsequent guarded $inc is what enforces the cap.
 */
const ensureUsageInitialized = async (companyId, kind) => {
  const field = `usage.${kind}`;
  const company = await Company.findById(companyId).select(field).lean();
  const already = company && company.usage && company.usage[kind];
  if (typeof already === "number") return;
  const real = await COUNTERS[kind](companyId);
  await Company.updateOne(
    { _id: companyId, [field]: { $exists: false } },
    { $set: { [field]: real } }
  );
};

/**
 * Atomically reserves `incrementBy` slots of `kind` for the tenant. Returns
 * true when reserved, false when it would exceed the cap. The conditional
 * filter (`usage.kind <= limit - n`) makes the check-and-increment a single
 * atomic operation, closing the TOCTOU race (TOS-003).
 */
const reserveCapacity = async (company, kind, incrementBy = 1) => {
  if (!COUNTERS[kind]) throw new Error(`Unknown plan limit kind: ${kind}`);
  const companyId = company._id || company.id;
  const limit = getEffectiveLimit(company, kind);
  if (limit === null) return { reserved: true, limit: null }; // unlimited

  await ensureUsageInitialized(companyId, kind);
  const field = `usage.${kind}`;
  const updated = await Company.findOneAndUpdate(
    { _id: companyId, [field]: { $lte: limit - incrementBy } },
    { $inc: { [field]: incrementBy } },
    { new: true }
  ).lean();

  if (!updated) {
    const company2 = await Company.findById(companyId).select(field).lean();
    const current = (company2 && company2.usage && company2.usage[kind]) ?? limit;
    return { reserved: false, limit, current };
  }
  return { reserved: true, limit };
};

/** Compensates a reservation when the downstream create failed. */
const releaseCapacity = async (companyId, kind, decrementBy = 1) => {
  if (!COUNTERS[kind]) return;
  await Company.updateOne(
    { _id: companyId, [`usage.${kind}`]: { $gte: decrementBy } },
    { $inc: { [`usage.${kind}`]: -decrementBy } }
  );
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

module.exports = {
  LIMIT_KINDS,
  checkCapacity,
  reserveCapacity,
  releaseCapacity,
  ensureUsageInitialized,
  limitReachedPayload,
  getUsageSummary,
  getEffectiveLimit
};
