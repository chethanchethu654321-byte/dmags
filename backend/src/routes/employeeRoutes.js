const express = require("express");
const {
  convertCandidateToEmployee,
  createEmployeeManual,
  bulkCreateEmployees,
  listEmployees
} = require("../controllers/employeeController");
const { auth, requireRoles } = require("../middlewares/auth");
const asyncHandler = require("../middlewares/asyncHandler");

const router = express.Router();

router.use(auth);
router.get("/", asyncHandler(listEmployees));
router.post("/bulk", requireRoles("Admin", "HR"), asyncHandler(bulkCreateEmployees));
router.post("/convert", requireRoles("Admin", "HR"), asyncHandler(convertCandidateToEmployee));
router.post("/", requireRoles("Admin", "HR"), asyncHandler(createEmployeeManual));

module.exports = router;
