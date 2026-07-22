const express = require("express");
const c = require("../controllers/staffingController");
const { auth, requireRoles } = require("../middlewares/auth");
const asyncHandler = require("../middlewares/asyncHandler");
const validate = require("../middlewares/validate");
const s = require("../validation/schemas");

const router = express.Router();
router.use(auth);

const manage = requireRoles("Admin", "HR", "Recruiter");
const finance = requireRoles("Admin", "HR");

// Clients & vendors
router.get("/clients", manage, asyncHandler(c.listClients));
router.post("/clients", manage, validate({ body: s.clientCreate }), asyncHandler(c.createClient));
router.put("/clients/:id", manage, validate({ body: s.clientUpdate }), asyncHandler(c.updateClient));
router.get("/vendors", manage, asyncHandler(c.listVendors));
router.post("/vendors", manage, validate({ body: s.vendorCreate }), asyncHandler(c.createVendor));

// Placements, bench, margin
router.get("/placements", manage, asyncHandler(c.listPlacements));
router.post("/placements", finance, validate({ body: s.placementCreate }), asyncHandler(c.createPlacement));
router.patch("/placements/:id/status", finance, validate({ body: s.placementStatusUpdate }), asyncHandler(c.updatePlacementStatus));
router.get("/bench", manage, asyncHandler(c.listBench));
router.get("/margin", finance, asyncHandler(c.getMarginSummary));

// Submissions
router.get("/submissions", manage, asyncHandler(c.listSubmissions));
router.post("/submissions", manage, validate({ body: s.submissionCreate }), asyncHandler(c.createSubmission));
router.put("/submissions/:id/status", manage, validate({ body: s.submissionStatusUpdate }), asyncHandler(c.updateSubmissionStatus));

// Timesheets
router.get("/timesheets", manage, asyncHandler(c.listTimesheets));
router.post("/timesheets", manage, validate({ body: s.timesheetCreate }), asyncHandler(c.createTimesheet));
router.put("/timesheets/:id/status", finance, validate({ body: s.timesheetStatusUpdate }), asyncHandler(c.updateTimesheetStatus));

// Client invoices
router.get("/invoices", finance, asyncHandler(c.listInvoices));
router.post("/invoices/from-timesheet/:timesheetId", finance, asyncHandler(c.generateInvoiceFromTimesheet));
router.put("/invoices/:id/status", finance, validate({ body: s.clientInvoiceStatusUpdate }), asyncHandler(c.updateInvoiceStatus));

module.exports = router;
