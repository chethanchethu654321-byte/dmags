const ApprovalChain = require("../models/ApprovalChain");
const ApprovalRequest = require("../models/ApprovalRequest");
const { act, registerFinalizer } = require("../services/approvalEngine");
const { settleLeaveDecision } = require("../services/leaveApproval");
const { recordAudit } = require("../services/auditService");
const { notifyUser } = require("../services/notify");
const Employee = require("../models/Employee");

// Terminal action for a leave approval routed through a chain: settle the
// balance and set the leave status, then notify the applicant.
registerFinalizer("leave", async (request, decision) => {
  const result = await settleLeaveDecision({ companyId: request.companyId, leaveId: request.entityId, status: decision });
  if (result.leave) {
    const emp = await Employee.findOne({ _id: result.leave.employeeId, companyId: request.companyId })
      .select("userId")
      .lean();
    if (emp?.userId) {
      await notifyUser({
        companyId: request.companyId,
        userId: emp.userId,
        type: "leave.decided",
        title: `Leave ${decision.toLowerCase()}`,
        body: `Your leave request was ${decision.toLowerCase()} after review.`,
        link: "/dashboard/employee#leaves"
      });
    }
  }
});

const configureChain = async (req, res) => {
  const { entityType } = req.params;
  const { steps, active } = req.body;
  const ordered = [...steps].sort((a, b) => a.order - b.order);
  const chain = await ApprovalChain.findOneAndUpdate(
    { companyId: req.user.companyId, entityType },
    { $set: { steps: ordered, active: active !== false } },
    { new: true, upsert: true, setDefaultsOnInsert: true }
  );
  await recordAudit({
    companyId: req.user.companyId,
    actorUserId: req.user.userId,
    action: "approval.chain_configured",
    resourceType: "ApprovalChain",
    resourceId: chain._id,
    metadata: { entityType, steps: ordered.length },
    req
  });
  return res.json(chain);
};

const listChains = async (req, res) => {
  const chains = await ApprovalChain.find({ companyId: req.user.companyId }).lean();
  return res.json({ data: chains });
};

const listRequests = async (req, res) => {
  const filter = { companyId: req.user.companyId };
  // Coerce to string so a query-operator object (?status[$ne]=x) cannot survive as
  // a Mongo operator. (Scope is already tenant-bound by companyId above, so this is
  // defense-in-depth against intra-tenant filter manipulation, not a boundary.)
  if (req.query.status) filter.status = String(req.query.status);
  if (req.query.entityType) filter.entityType = String(req.query.entityType);
  const data = await ApprovalRequest.find(filter).sort({ createdAt: -1 }).limit(100).lean();
  return res.json({ data });
};

/** Pending requests whose current step this user's role can approve. */
const listPendingForMe = async (req, res) => {
  const pending = await ApprovalRequest.find({ companyId: req.user.companyId, status: "Pending" })
    .sort({ createdAt: 1 })
    .lean();
  const mine = pending.filter((r) => {
    const step = r.steps.find((s) => s.order === r.currentStep);
    return step && step.approverRole === req.user.role;
  });
  return res.json({ data: mine });
};

const actOnRequest = async (req, res) => {
  const { decision, comment } = req.body;
  const result = await act({
    requestId: req.params.id,
    companyId: req.user.companyId,
    actorUserId: req.user.userId,
    actorRole: req.user.role,
    decision,
    comment
  });
  if (result.error) return res.status(result.error.status).json({ message: result.error.message });

  await recordAudit({
    companyId: req.user.companyId,
    actorUserId: req.user.userId,
    action: "approval.step_decided",
    resourceType: "ApprovalRequest",
    resourceId: result.request._id,
    metadata: { decision, finalized: result.finalized, entityType: result.request.entityType },
    req
  });
  return res.json({ request: result.request, finalized: result.finalized });
};

module.exports = { configureChain, listChains, listRequests, listPendingForMe, actOnRequest };
