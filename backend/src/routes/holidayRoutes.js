const express = require("express");
const { createHoliday, listHolidays, deleteHoliday } = require("../controllers/holidayController");
const { auth, requireRoles } = require("../middlewares/auth");
const asyncHandler = require("../middlewares/asyncHandler");

const router = express.Router();
router.use(auth);

router.get("/", asyncHandler(listHolidays));
router.post("/", requireRoles("Admin", "HR"), asyncHandler(createHoliday));
router.delete("/:id", requireRoles("Admin", "HR"), asyncHandler(deleteHoliday));

module.exports = router;
