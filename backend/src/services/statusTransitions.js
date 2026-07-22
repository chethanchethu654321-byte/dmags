/**
 * Status state machines (TOS-010). Enum validity is enforced by the Zod
 * schemas; this enforces *legal transitions* so records cannot move backward
 * illogically (e.g. an Accepted offer flipping to Draft, a Paid reimbursement
 * reverting to Pending).
 */
const TRANSITIONS = {
  offer: {
    Draft: ["Sent", "Declined"],
    Sent: ["Accepted", "Declined"],
    Accepted: [],
    Declined: []
  },
  reimbursement: {
    Pending: ["Approved", "Rejected"],
    Approved: ["Paid", "Rejected"],
    Rejected: [],
    Paid: []
  },
  leave: {
    // Approvals can be corrected (approve → reject restores balance, and back).
    Pending: ["Approved", "Rejected"],
    Approved: ["Rejected"],
    Rejected: ["Approved"]
  }
};

/**
 * Returns null when the transition is legal, or an error message string.
 * A no-op (from === to) is treated as illegal so callers surface a clear 4xx.
 */
const checkTransition = (entity, fromStatus, toStatus) => {
  const map = TRANSITIONS[entity];
  if (!map) return `Unknown entity "${entity}"`;
  if (fromStatus === toStatus) return `Already in status "${toStatus}"`;
  const allowed = map[fromStatus] || [];
  if (!allowed.includes(toStatus)) {
    return `Cannot change ${entity} status from ${fromStatus} to ${toStatus}`;
  }
  return null;
};

module.exports = { TRANSITIONS, checkTransition };
