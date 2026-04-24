const OfferLetter = require("../models/OfferLetter");
const Candidate = require("../models/Candidate");
const { parseListPagination } = require("../utils/listPagination");

const createOfferLetter = async (req, res) => {
  const { candidateId, offeredRole, ctc, joiningDate, content } = req.body;
  const candidate = await Candidate.findOne({ _id: candidateId, companyId: req.user.companyId }).lean();
  if (!candidate) return res.status(404).json({ message: "Candidate not found" });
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
  const offer = await OfferLetter.findOneAndUpdate(
    { _id: req.params.id, companyId: req.user.companyId },
    { status: req.body.status },
    { new: true }
  );
  if (!offer) return res.status(404).json({ message: "Offer letter not found" });
  return res.json(offer);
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

module.exports = {
  createOfferLetter,
  updateOfferStatus,
  listOffers
};
