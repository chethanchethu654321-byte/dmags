const express = require("express");
const { moveCandidateStage, getPipelineLogs, getKanbanView } = require("../controllers/pipelineController");
const { auth, requireRoles } = require("../middlewares/auth");
const asyncHandler = require("../middlewares/asyncHandler");

const router = express.Router();

router.use(auth);
router.post("/move", requireRoles("Admin", "HR", "Recruiter"), asyncHandler(moveCandidateStage));
router.get("/", asyncHandler(getKanbanView));
router.get("/:candidateId/logs", asyncHandler(getPipelineLogs));

module.exports = router;
