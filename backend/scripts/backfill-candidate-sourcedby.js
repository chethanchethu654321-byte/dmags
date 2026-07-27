/**
 * P0 backfill: explicitly set `sourcedBy: null` on candidates created before
 * recruiter attribution (P1). Idempotent — only touches docs missing the field.
 *
 * Usage:  MONGO_URI="mongodb://..." node scripts/backfill-candidate-sourcedby.js
 *
 * Safe to run repeatedly; a second run matches zero documents.
 */
const mongoose = require("mongoose");
const Candidate = require("../src/models/Candidate");

const run = async () => {
  const mongoUri = process.env.MONGO_URI;
  if (!mongoUri) {
    console.error("MONGO_URI is required");
    process.exit(1);
  }
  await mongoose.connect(mongoUri);
  try {
    const res = await Candidate.updateMany(
      { sourcedBy: { $exists: false } },
      { $set: { sourcedBy: null } }
    );
    const matched = res.matchedCount ?? res.n ?? 0;
    const modified = res.modifiedCount ?? res.nModified ?? 0;
    console.log(`Candidates matched: ${matched}, updated: ${modified}`);
  } finally {
    await mongoose.connection.close();
  }
};

run().catch((err) => {
  console.error("Backfill failed:", err);
  process.exit(1);
});
