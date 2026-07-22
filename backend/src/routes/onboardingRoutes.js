const express = require("express");
const { createTask, listTasks, updateTaskStatus } = require("../controllers/onboardingController");
const { auth, requireRoles } = require("../middlewares/auth");
const asyncHandler = require("../middlewares/asyncHandler");
const validate = require("../middlewares/validate");
const { onboardingTaskCreate, onboardingTaskStatus } = require("../validation/schemas");

const router = express.Router();
router.use(auth);

router.get("/tasks", asyncHandler(listTasks));
router.post("/tasks", requireRoles("Admin", "HR"), validate({ body: onboardingTaskCreate }), asyncHandler(createTask));
router.put(
  "/tasks/:id/status",
  requireRoles("Admin", "HR"),
  validate({ body: onboardingTaskStatus }),
  asyncHandler(updateTaskStatus)
);

module.exports = router;
