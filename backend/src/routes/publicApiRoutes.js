const express = require("express");
const Candidate = require("../models/Candidate");
const Employee = require("../models/Employee");
const apiKeyAuth = require("../middlewares/apiKeyAuth");
const asyncHandler = require("../middlewares/asyncHandler");

/**
 * Public programmatic API (v1), authenticated by API key. Read-only for now,
 * scoped to the key's tenant. Consistent { data, page, limit, total } envelope.
 */
const router = express.Router();
router.use(apiKeyAuth);

const paginate = (req) => {
  const page = Math.max(Number(req.query.page) || 1, 1);
  const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 100);
  return { page, limit, skip: (page - 1) * limit };
};

router.get(
  "/candidates",
  asyncHandler(async (req, res) => {
    const { page, limit, skip } = paginate(req);
    const filter = { companyId: req.apiClient.companyId };
    const [data, total] = await Promise.all([
      Candidate.find(filter).select("fullName email phone stage jobId aiScore createdAt").sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      Candidate.countDocuments(filter)
    ]);
    return res.json({ page, limit, total, data });
  })
);

router.get(
  "/employees",
  asyncHandler(async (req, res) => {
    const { page, limit, skip } = paginate(req);
    const filter = { companyId: req.apiClient.companyId, status: { $ne: "Exited" } };
    const [data, total] = await Promise.all([
      Employee.find(filter).populate("userId", "name email").select("employeeCode designation department employmentType userId createdAt").sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      Employee.countDocuments(filter)
    ]);
    return res.json({ page, limit, total, data });
  })
);

module.exports = router;
