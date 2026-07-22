const mongoose = require("mongoose");

/**
 * Programmatic API key for a tenant. Only the SHA-256 hash is stored; the raw
 * key (prefix.secret) is shown once at creation. `scope` limits it to reads.
 */
const apiKeySchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true, index: true },
    name: { type: String, required: true, trim: true },
    prefix: { type: String, required: true, index: true }, // public identifier
    keyHash: { type: String, required: true, unique: true },
    scope: { type: String, enum: ["read", "read_write"], default: "read" },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    lastUsedAt: { type: Date, default: null },
    revokedAt: { type: Date, default: null }
  },
  { timestamps: true }
);

module.exports = mongoose.model("ApiKey", apiKeySchema);
