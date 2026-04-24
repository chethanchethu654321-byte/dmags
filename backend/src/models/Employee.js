const mongoose = require("mongoose");

const employeeSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true, index: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, unique: true },
    candidateId: { type: mongoose.Schema.Types.ObjectId, ref: "Candidate" },
    employeeCode: { type: String, required: true },
    designation: { type: String, trim: true },
    department: { type: String, trim: true },
    joinDate: { type: Date, required: true },
    salary: { type: Number, default: 0 }
  },
  { timestamps: true }
);

employeeSchema.index({ companyId: 1, employeeCode: 1 }, { unique: true });
employeeSchema.index({ companyId: 1, createdAt: -1 });

module.exports = mongoose.model("Employee", employeeSchema);
