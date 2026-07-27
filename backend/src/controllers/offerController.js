const OfferLetter = require("../models/OfferLetter");
const Candidate = require("../models/Candidate");
const ApprovalChain = require("../models/ApprovalChain");
const { parseListPagination } = require("../utils/listPagination");
const { checkTransition } = require("../services/statusTransitions");
const { recordAudit } = require("../services/auditService");
const { dispatchEvent } = require("../services/webhookDispatch");
const { registerFinalizer, createRequestIfConfigured } = require("../services/approvalEngine");
const { notifyRole, notifyUser } = require("../services/notify");

// Recruiter proposes -> HR Manager reviews -> Admin generates. Seeded per tenant
// on first offer request; a tenant may customize it via the approvals config.
const DEFAULT_OFFER_CHAIN = [
  { order: 1, approverRole: "HR" },
  { order: 2, approverRole: "Admin" }
];

// Pipeline stages that an offer's lifecycle may advance a candidate into.
const EARLY_STAGES = ["Applied", "Screening", "Interview"];

/**
 * Shared offer-letter creation used by both the direct create route and the
 * approval-chain finalizer, so the candidate guard stays in one place.
 * @param {{ companyId: any, candidateId: any, offeredRole: string, ctc: number, joiningDate: any, content: string }} data
 * @returns {Promise<{ offer: any } | { error: { status: number, message: string } }>}
 */
const createOfferFromData = async ({ companyId, candidateId, offeredRole, ctc, joiningDate, content }) => {
  const candidate = await Candidate.findOne({ _id: candidateId, companyId }).lean();
  if (!candidate) return { error: { status: 404, message: "Candidate not found" } };
  if (candidate.stage === "Rejected" || candidate.stage === "Hired") {
    return {
      error: { status: 409, message: `Cannot create an offer for a candidate in the "${candidate.stage}" stage.` }
    };
  }
  const offer = await OfferLetter.create({
    companyId,
    candidateId,
    offeredRole,
    ctc,
    joiningDate,
    content,
    status: "Draft"
  });
  return { offer };
};

// Approval-chain finalizer for offers. When the offer request reaches its final
// step: Approved -> the proposal (carried in request.metadata) becomes a Draft
// OfferLetter and the requesting recruiter is told it was generated; Rejected
// (incl. HR sending it back) -> the recruiter is told it was declined.
registerFinalizer("offer", async (request, decision) => {
  const m = request.metadata || {};
  if (decision === "Approved") {
    await createOfferFromData({
      companyId: request.companyId,
      candidateId: m.candidateId,
      offeredRole: m.offeredRole,
      ctc: m.ctc,
      joiningDate: m.joiningDate,
      content: m.content
    });
    await notifyUser({
      companyId: request.companyId,
      userId: request.requestedBy,
      type: "offer.generated",
      title: "Offer letter generated",
      body: `The offer you proposed for "${m.offeredRole}" has been generated.`,
      link: "/dashboard/recruiter"
    });
  } else {
    await notifyUser({
      companyId: request.companyId,
      userId: request.requestedBy,
      type: "offer.declined",
      title: "Offer request declined",
      body: `Your offer request for "${m.offeredRole}" was declined or sent back for changes.`,
      link: "/dashboard/recruiter"
    });
  }
});

/** Ensure an active offer approval chain exists for the tenant (seed default). */
const ensureOfferChain = async (companyId) => {
  const active = await ApprovalChain.findOne({ companyId, entityType: "offer", active: true }).lean();
  if (active && active.steps && active.steps.length) return active;
  // Reactivate an existing (customized) chain, or insert the default.
  return ApprovalChain.findOneAndUpdate(
    { companyId, entityType: "offer" },
    { $set: { active: true }, $setOnInsert: { steps: DEFAULT_OFFER_CHAIN } },
    { new: true, upsert: true, setDefaultsOnInsert: true }
  );
};

/**
 * A recruiter (or Admin/HR) raises an offer PROPOSAL for a candidate. It enters
 * the offer approval chain (HR Manager review -> Admin generates); the actual
 * OfferLetter is created only when the chain finalizes as Approved. HR is
 * notified that a request awaits review.
 */
const requestOffer = async (req, res) => {
  const { candidateId, offeredRole, ctc, joiningDate, content } = req.body;
  const candidate = await Candidate.findOne({ _id: candidateId, companyId: req.user.companyId }).lean();
  if (!candidate) return res.status(404).json({ message: "Candidate not found" });
  if (candidate.stage === "Rejected" || candidate.stage === "Hired") {
    return res.status(409).json({ message: `Cannot request an offer for a candidate in the "${candidate.stage}" stage.` });
  }

  await ensureOfferChain(req.user.companyId);
  const requestDoc = await createRequestIfConfigured({
    companyId: req.user.companyId,
    entityType: "offer",
    entityId: candidateId,
    requestedBy: req.user.userId,
    metadata: { candidateId: String(candidateId), offeredRole, ctc, joiningDate, content }
  });

  await notifyRole({
    companyId: req.user.companyId,
    roles: ["HR"],
    type: "offer.requested",
    title: "New offer request to review",
    body: `An offer for "${offeredRole}" awaits your review.`,
    link: "/dashboard/hr"
  });
  await recordAudit({
    companyId: req.user.companyId,
    actorUserId: req.user.userId,
    action: "offer.requested",
    resourceType: "ApprovalRequest",
    resourceId: requestDoc ? requestDoc._id : undefined,
    metadata: { candidateId: String(candidateId), offeredRole },
    req
  });

  return res.status(201).json({
    approvalRequestId: requestDoc ? requestDoc._id : null,
    message: "Offer request submitted for review."
  });
};

const createOfferLetter = async (req, res) => {
  const { candidateId, offeredRole, ctc, joiningDate, content } = req.body;
  const result = await createOfferFromData({
    companyId: req.user.companyId,
    candidateId,
    offeredRole,
    ctc,
    joiningDate,
    content
  });
  if (result.error) return res.status(result.error.status).json({ message: result.error.message });
  return res.status(201).json(result.offer);
};

const updateOfferStatus = async (req, res) => {
  const current = await OfferLetter.findOne({ _id: req.params.id, companyId: req.user.companyId });
  if (!current) return res.status(404).json({ message: "Offer letter not found" });

  const transitionError = checkTransition("offer", current.status, req.body.status);
  if (transitionError) return res.status(409).json({ message: transitionError });

  current.status = req.body.status;
  await current.save();

  // Keep the pipeline consistent with the offer lifecycle (TOS-004): an
  // accepted offer advances the candidate to the Offer stage if still earlier.
  if (req.body.status === "Accepted") {
    await Candidate.updateOne(
      { _id: current.candidateId, companyId: req.user.companyId, stage: { $in: EARLY_STAGES } },
      { $set: { stage: "Offer" } }
    );
    void dispatchEvent({
      companyId: req.user.companyId,
      event: "offer.accepted",
      data: { offerId: String(current._id), candidateId: String(current.candidateId), role: current.offeredRole }
    });
  }

  await recordAudit({
    companyId: req.user.companyId,
    actorUserId: req.user.userId,
    action: "offer.status_changed",
    resourceType: "OfferLetter",
    resourceId: current._id,
    metadata: { to: req.body.status },
    req
  });
  return res.json(current);
};

const listOffers = async (req, res) => {
  if (req.user.role === "Employee") {
    return res.status(403).json({ message: "Forbidden" });
  }
  if (req.user.role !== "Admin" && req.user.role !== "HR" && req.user.role !== "Recruiter") {
    return res.status(403).json({ message: "Forbidden" });
  }

  const { page, limit, skip } = parseListPagination(req.query);
  const filter = { companyId: req.user.companyId };
  const [data, total] = await Promise.all([
    OfferLetter.find(filter)
      .populate("candidateId", "fullName email")
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    OfferLetter.countDocuments(filter)
  ]);
  return res.json({ page, limit, total, data });
};

const downloadOfferPdf = async (req, res) => {
  const offer = await OfferLetter.findOne({ _id: req.params.id, companyId: req.user.companyId })
    .populate("candidateId", "fullName")
    .lean();
  if (!offer) return res.status(404).json({ message: "Offer letter not found" });

  const Company = require("../models/Company");
  const { buildOfferPdfBuffer } = require("../services/offerPdf");
  const company = await Company.findById(req.user.companyId).select("name").lean();
  const pdf = await buildOfferPdfBuffer({
    companyName: company?.name,
    candidateName: offer.candidateId?.fullName,
    offer
  });

  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="offer-${offer._id}.pdf"`);
  return res.send(pdf);
};

module.exports = {
  requestOffer,
  createOfferLetter,
  updateOfferStatus,
  listOffers,
  downloadOfferPdf
};
