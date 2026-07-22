const { reserveCapacity, releaseCapacity, limitReachedPayload } = require("../services/planLimits");

/**
 * Atomically reserves plan capacity before a create route runs, closing the
 * TOCTOU race in the old count-then-act check (TOS-003). If the downstream
 * handler fails (response status >= 400 or the request errors), the reserved
 * slot(s) are released so a failed create does not permanently consume quota.
 *
 * `getIncrement` lets bulk routes reserve the whole incoming batch at once.
 */
const enforcePlanLimit = (kind, getIncrement) => async (req, res, next) => {
  try {
    const incrementBy = Math.max(1, getIncrement ? Number(getIncrement(req)) || 1 : 1);
    const result = await reserveCapacity(req.tenantCompany, kind, incrementBy);
    if (!result.reserved) {
      return res.status(403).json(limitReachedPayload(kind, { limit: result.limit, current: result.current }));
    }
    // Bulk handlers may create fewer than reserved (duplicates skipped); they
    // read this to release the unused difference.
    req.planReservation = { kind, amount: incrementBy, enforced: result.limit !== null };

    if (result.limit !== null) {
      // Release the reservation if the create ultimately did not succeed.
      let settled = false;
      const compensateIfFailed = () => {
        if (settled) return;
        settled = true;
        if (res.statusCode >= 400) {
          releaseCapacity(req.tenantCompany._id || req.tenantCompany.id, kind, incrementBy).catch(() => {});
        }
      };
      res.on("finish", compensateIfFailed);
      res.on("close", compensateIfFailed);
    }
    return next();
  } catch (error) {
    return next(error);
  }
};

module.exports = enforcePlanLimit;
