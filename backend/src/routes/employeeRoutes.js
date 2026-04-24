const express = require("express");
const { convertCandidateToEmployee, listEmployees } = require("../controllers/employeeController");
const { auth, requireRoles } = require("../middlewares/auth");
const asyncHandler = require("../middlewares/asyncHandler");

const router = express.Router();

router.use(auth);
router.get("/", asyncHandler(listEmployees));
router.post("/convert", requireRoles("Admin", "HR"), asyncHandler(convertCandidateToEmployee));

module.exports = router;
