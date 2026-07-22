const express = require("express");
const { createOfferLetter, updateOfferStatus, listOffers } = require("../controllers/offerController");
const { auth, requireRoles } = require("../middlewares/auth");
const asyncHandler = require("../middlewares/asyncHandler");
const validate = require("../middlewares/validate");
const { offerCreate, offerStatusUpdate } = require("../validation/schemas");

const router = express.Router();
router.use(auth);

router.get("/", asyncHandler(listOffers));
router.post("/", requireRoles("Admin", "HR"), validate({ body: offerCreate }), asyncHandler(createOfferLetter));
router.put("/:id/status", requireRoles("Admin", "HR"), validate({ body: offerStatusUpdate }), asyncHandler(updateOfferStatus));

module.exports = router;
