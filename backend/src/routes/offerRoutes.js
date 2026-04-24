const express = require("express");
const { createOfferLetter, updateOfferStatus, listOffers } = require("../controllers/offerController");
const { auth, requireRoles } = require("../middlewares/auth");
const asyncHandler = require("../middlewares/asyncHandler");

const router = express.Router();
router.use(auth);

router.get("/", asyncHandler(listOffers));
router.post("/", requireRoles("Admin", "HR"), asyncHandler(createOfferLetter));
router.put("/:id/status", requireRoles("Admin", "HR"), asyncHandler(updateOfferStatus));

module.exports = router;
