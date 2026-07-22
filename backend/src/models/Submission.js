const mongoose = require("mongoose");

/**
 * A candidate or bench consultant submitted to a client for a role, tracked
 * through the client-side interview funnel before a placement is created.
 */
const submissionSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true, index: true },
    clientId: { type: mongoose.Schema.Types.ObjectId, ref: "Client", required: true, index: true },
    candidateId: { type: mongoose.Schema.Types.ObjectId, ref: "Candidate" },
    employeeId: { type: mongoose.Schema.Types.ObjectId, ref: "Employee" },
    consultantName: { type: String, trim: true },
    role: { type: String, required: true, trim: true },
    submittedBillRate: { type: Number, min: 0 },
    currency: { type: String, default: "INR", uppercase: true, maxlength: 3 },
    status: {
      type: String,
      enum: ["Submitted", "Interviewing", "Selected", "Rejected", "Onboarded"],
      default: "Submitted",
      index: true
    },
    notes: { type: String, trim: true }
  },
  { timestamps: true }
);

submissionSchema.index({ companyId: 1, clientId: 1, status: 1 });

module.exports = mongoose.model("Submission", submissionSchema);
