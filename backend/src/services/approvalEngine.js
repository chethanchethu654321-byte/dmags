// @ts-check
const ApprovalChain = require("../models/ApprovalChain");
const ApprovalRequest = require("../models/ApprovalRequest");
const { notifyRole } = require("./notify");

/**
 * Finalizers run the real state change when a request reaches a terminal
 * decision (e.g. actually approve a leave and deduct the balance).
 * @type {Record<string, (req: any, decision: "Approved"|"Rejected") => Promise<void>>}
 */
const finalizers = {};

/**
 * Registers the terminal action for an entity type.
 * @param {string} entityType
 * @param {(req: any, decision: "Approved"|"Rejected") => Promise<void>} fn
 */
const registerFinalizer = (entityType, fn) => {
  finalizers[entityType] = fn;
};

/**
 * @param {string|object} companyId
 * @param {string} entityType
 * @returns {Promise<any|null>} the active chain with steps, or null
 */
const getActiveChain = async (companyId, entityType) => {
  const chain = await ApprovalChain.findOne({ companyId, entityType, active: true }).lean();
  if (!chain || !chain.steps || chain.steps.length === 0) return null;
  return chain;
};

/**
 * Creates an approval request from the configured chain, if one exists.
 * Returns the request, or null when no chain is configured (caller then keeps
 * its existing direct-approval behavior — this keeps the engine opt-in).
 * @param {{ companyId: any, entityType: string, entityId: any, requestedBy?: any, metadata?: object }} params
 * @returns {Promise<any|null>}
 */
const createRequestIfConfigured = async ({ companyId, entityType, entityId, requestedBy, metadata = {} }) => {
  const chain = await getActiveChain(companyId, entityType);
  if (!chain) return null;
  const steps = [...chain.steps]
    .sort((a, b) => a.order - b.order)
    .map((s) => ({ order: s.order, approverRole: s.approverRole, decision: "Pending" }));
  return ApprovalRequest.create({
    companyId,
    entityType,
    entityId,
    requestedBy,
    status: "Pending",
    currentStep: steps[0].order,
    steps,
    metadata
  });
};

/**
 * Applies a decision to the request's current step on behalf of an actor.
 * Returns { request, finalized, error }. A Rejected step ends the request; an
 * Approved final step ends it and fires the finalizer.
 * @param {{ requestId: any, companyId: any, actorUserId: any, actorRole: string, decision: "Approved"|"Rejected", comment?: string }} params
 */
const act = async ({ requestId, companyId, actorUserId, actorRole, decision, comment }) => {
  const request = await ApprovalRequest.findOne({ _id: requestId, companyId });
  if (!request) return { error: { status: 404, message: "Approval request not found" } };
  if (request.status !== "Pending") {
    return { error: { status: 409, message: `This request is already ${request.status.toLowerCase()}` } };
  }

  const step = request.steps.find((s) => s.order === request.currentStep);
  if (!step) return { error: { status: 409, message: "No pending step" } };
  if (step.approverRole !== actorRole) {
    return { error: { status: 403, message: `This step requires a ${step.approverRole} approver` } };
  }

  step.decision = decision;
  step.decidedBy = actorUserId;
  step.decidedAt = new Date();
  if (comment) step.comment = comment;

  let finalized = false;
  /** @type {string|null} */
  let nextApproverRole = null;
  if (decision === "Rejected") {
    request.status = "Rejected";
    finalized = true;
  } else {
    const remaining = request.steps.filter((s) => s.order > request.currentStep).sort((a, b) => a.order - b.order);
    if (remaining.length === 0) {
      request.status = "Approved";
      finalized = true;
    } else {
      request.currentStep = remaining[0].order;
      nextApproverRole = remaining[0].approverRole;
    }
  }
  await request.save();

  if (finalized && finalizers[request.entityType]) {
    // Narrow: when finalized, status is terminal (Approved | Rejected).
    const terminal = /** @type {"Approved"|"Rejected"} */ (request.status);
    await finalizers[request.entityType](request, terminal);
  } else if (nextApproverRole) {
    // Not finalized: the request advanced a step — let the next approver(s) know
    // it is now their turn (best-effort; notifications never break the flow).
    await notifyRole({
      companyId: request.companyId,
      roles: [nextApproverRole],
      type: `${request.entityType}.approval_pending`,
      title: "An approval awaits your review",
      body: `A ${request.entityType} request has advanced to your step.`,
      link: "/dashboard"
    });
  }
  return { request, finalized };
};

module.exports = { registerFinalizer, getActiveChain, createRequestIfConfigured, act, finalizers };
