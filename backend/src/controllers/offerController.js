const OfferLetter = require("../models/OfferLetter");
const Candidate = require("../models/Candidate");
const { parseListPagination } = require("../utils/listPagination");
const { checkTransition } = require("../services/statusTransitions");
const { recordAudit } = require("../services/auditService");
const { dispatchEvent } = require("../services/webhookDispatch");
const { registerFinalizer } = require("../services/approvalEngine");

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

// Dormant approval-chain finalizer for offers (P0 scaffolding). When a tenant
// configures an "offer" chain (P4) and its final step is Approved, the offer
// proposed by the recruiter (carried in request.metadata) becomes a Draft
// OfferLetter. Inert until a chain + request-creation route exist (P4): with no
// "offer" chain configured, no request is ever created, so this never fires.
registerFinalizer("offer", async (request, decision) => {
  if (decision !== "Approved") return;
  const m = request.metadata || {};
  await createOfferFromData({
    companyId: request.companyId,
    candidateId: m.candidateId,
    offeredRole: m.offeredRole,
    ctc: m.ctc,
    joiningDate: m.joiningDate,
    content: m.content
  });
});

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
  createOfferLetter,
  updateOfferStatus,
  listOffers,
  downloadOfferPdf
};
