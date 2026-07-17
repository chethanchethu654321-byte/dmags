const mongoose = require("mongoose");

/**
 * Single-use tokens for password reset and email verification.
 * Only the SHA-256 hash of the token is stored; the raw token goes to the user's email.
 */
const authTokenSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true, index: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    purpose: { type: String, enum: ["password_reset", "email_verify"], required: true },
    tokenHash: { type: String, required: true, unique: true },
    expiresAt: { type: Date, required: true },
    usedAt: { type: Date, default: null }
  },
  { timestamps: true }
);

// Mongo TTL cleanup once the token expires (runs ~every 60s server-side).
authTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.model("AuthToken", authTokenSchema);
