const express = require("express");
const {
  convertCandidateToEmployee,
  createEmployeeManual,
  bulkCreateEmployees,
  listEmployees,
  offboardEmployee,
  setEmployeeManager,
  getDirectReports
} = require("../controllers/employeeController");
const { auth, requireRoles } = require("../middlewares/auth");
const asyncHandler = require("../middlewares/asyncHandler");
const enforcePlanLimit = require("../middlewares/enforcePlanLimit");
const validate = require("../middlewares/validate");
const {
  employeeConvert,
  employeeManualCreate,
  employeeBulk,
  employeeOffboard,
  employeeSetManager
} = require("../validation/schemas");

const router = express.Router();

router.use(auth);
router.get("/", asyncHandler(listEmployees));
router.get("/:id/reports", asyncHandler(getDirectReports));
router.post(
  "/:id/offboard",
  requireRoles("Admin", "HR"),
  validate({ body: employeeOffboard }),
  asyncHandler(offboardEmployee)
);
router.patch(
  "/:id/manager",
  requireRoles("Admin", "HR"),
  validate({ body: employeeSetManager }),
  asyncHandler(setEmployeeManager)
);
// Employee creation also creates a User login, so it consumes a seat.
router.post(
  "/bulk",
  requireRoles("Admin", "HR"),
  validate({ body: employeeBulk }),
  enforcePlanLimit("users", (req) => (Array.isArray(req.body.employees) ? req.body.employees.length : 1)),
  asyncHandler(bulkCreateEmployees)
);
router.post(
  "/convert",
  requireRoles("Admin", "HR"),
  validate({ body: employeeConvert }),
  enforcePlanLimit("users"),
  asyncHandler(convertCandidateToEmployee)
);
router.post(
  "/",
  requireRoles("Admin", "HR"),
  validate({ body: employeeManualCreate }),
  enforcePlanLimit("users"),
  asyncHandler(createEmployeeManual)
);

module.exports = router;
