const OfferLetter = require("../models/OfferLetter");
const Candidate = require("../models/Candidate");
const { parseListPagination } = require("../utils/listPagination");
const { checkTransition } = require("../services/statusTransitions");
const { recordAudit } = require("../services/auditService");
const { dispatchEvent } = require("../services/webhookDispatch");

// Pipeline stages that an offer's lifecycle may advance a candidate into.
const EARLY_STAGES = ["Applied", "Screening", "Interview"];

const createOfferLetter = async (req, res) => {
  const { candidateId, offeredRole, ctc, joiningDate, content } = req.body;
  const candidate = await Candidate.findOne({ _id: candidateId, companyId: req.user.companyId }).lean();
  if (!candidate) return res.status(404).json({ message: "Candidate not found" });
  if (candidate.stage === "Rejected" || candidate.stage === "Hired") {
    return res.status(409).json({
      message: `Cannot create an offer for a candidate in the "${candidate.stage}" stage.`
    });
  }
  const offer = await OfferLetter.create({
    companyId: req.user.companyId,
    candidateId,
    offeredRole,
    ctc,
    joiningDate,
    content,
    status: "Draft"
  });
  return res.status(201).json(offer);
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
