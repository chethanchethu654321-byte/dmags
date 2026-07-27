const express = require("express");
const { requestOffer, createOfferLetter, updateOfferStatus, listOffers, downloadOfferPdf } = require("../controllers/offerController");
const { auth, requireRoles } = require("../middlewares/auth");
const asyncHandler = require("../middlewares/asyncHandler");
const validate = require("../middlewares/validate");
const { offerCreate, offerStatusUpdate } = require("../validation/schemas");

const router = express.Router();
router.use(auth);

router.get("/", asyncHandler(listOffers));
router.get("/:id/pdf", requireRoles("Admin", "HR", "Recruiter"), asyncHandler(downloadOfferPdf));
// Recruiter proposes an offer -> routed through HR Manager review to Admin.
router.post("/requests", requireRoles("Admin", "HR", "Recruiter"), validate({ body: offerCreate }), asyncHandler(requestOffer));
// Direct generation is Admin-only (the terminal step of the approval chain, or
// an Admin override). HR Manager and Recruiter must go through /requests.
router.post("/", requireRoles("Admin"), validate({ body: offerCreate }), asyncHandler(createOfferLetter));
router.put("/:id/status", requireRoles("Admin", "HR"), validate({ body: offerStatusUpdate }), asyncHandler(updateOfferStatus));

module.exports = router;
