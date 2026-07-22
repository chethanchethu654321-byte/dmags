const mongoose = require("mongoose");

const userSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true, index: true },
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    password: { type: String, required: true },
    role: {
      type: String,
      enum: ["Admin", "HR", "Recruiter", "Employee"],
      required: true
    },
    emailVerifiedAt: { type: Date, default: null },
    /** Set when the account is disabled (e.g. employee offboarding). Blocks login. */
    disabledAt: { type: Date, default: null },
    /** TOTP MFA. Secret + backup codes are never returned by default (select:false). */
    mfaEnabled: { type: Boolean, default: false },
    mfaSecret: { type: String, default: null, select: false },
    mfaPendingSecret: { type: String, default: null, select: false },
    mfaBackupCodes: { type: [String], default: [], select: false },
    /** SCIM provisioning marker (external IdP-managed users). */
    externalId: { type: String, default: null }
  },
  { timestamps: true }
);

userSchema.index({ companyId: 1, email: 1 }, { unique: true });

module.exports = mongoose.model("User", userSchema);
