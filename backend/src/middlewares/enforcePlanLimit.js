const { checkCapacity, limitReachedPayload } = require("../services/planLimits");

/**
 * Blocks creation routes once the tenant hits its numeric plan ceiling.
 * `getIncrement` lets bulk routes count the incoming batch size so a single
 * request cannot overshoot the limit.
 */
const enforcePlanLimit = (kind, getIncrement) => async (req, res, next) => {
  try {
    const incrementBy = Math.max(1, getIncrement ? Number(getIncrement(req)) || 1 : 1);
    const capacity = await checkCapacity(req.tenantCompany, kind, incrementBy);
    if (!capacity.allowed) {
      return res.status(403).json(limitReachedPayload(kind, capacity));
    }
    return next();
  } catch (error) {
    return next(error);
  }
};

module.exports = enforcePlanLimit;
