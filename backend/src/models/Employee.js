const mongoose = require("mongoose");

const EMPLOYMENT_TYPES = ["Permanent", "Contract", "C2H", "Intern", "Consultant"];

const employeeSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true, index: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, unique: true },
    candidateId: { type: mongoose.Schema.Types.ObjectId, ref: "Candidate" },
    employeeCode: { type: String, required: true },
    designation: { type: String, trim: true },
    department: { type: String, trim: true },
    joinDate: { type: Date, required: true },
    salary: { type: Number, default: 0 },
    employmentType: {
      type: String,
      enum: EMPLOYMENT_TYPES,
      default: "Permanent"
    },
    /** Client-deployed / C2H and staffing context (structured UI fields; optional for internal employees). */
    staffingMeta: {
      type: mongoose.Schema.Types.Mixed,
      default: undefined
    },
    /** Reporting manager (org chart). */
    managerId: { type: mongoose.Schema.Types.ObjectId, ref: "Employee" },
    /** Employment status; Exited employees leave the active directory and free a seat. */
    status: { type: String, enum: ["Active", "Exited"], default: "Active", index: true },
    exitDate: { type: Date },
    exitType: { type: String, enum: ["Resignation", "Termination", "EndOfContract", "Other"] },
    exitReason: { type: String, trim: true }
  },
  { timestamps: true }
);

employeeSchema.index({ companyId: 1, employeeCode: 1 }, { unique: true });
employeeSchema.index({ companyId: 1, createdAt: -1 });

module.exports = mongoose.model("Employee", employeeSchema);
