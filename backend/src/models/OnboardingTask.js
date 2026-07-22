const mongoose = require("mongoose");

/**
 * A single onboarding checklist item for a new employee. Replaces the previous
 * "onboarding complete" single timestamp with trackable tasks.
 */
const onboardingTaskSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true, index: true },
    employeeId: { type: mongoose.Schema.Types.ObjectId, ref: "Employee", required: true, index: true },
    title: { type: String, required: true, trim: true },
    description: { type: String, trim: true },
    assigneeUserId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    dueDate: { type: Date },
    status: { type: String, enum: ["Pending", "Done"], default: "Pending" },
    completedAt: { type: Date }
  },
  { timestamps: true }
);

onboardingTaskSchema.index({ companyId: 1, employeeId: 1, status: 1 });

module.exports = mongoose.model("OnboardingTask", onboardingTaskSchema);
