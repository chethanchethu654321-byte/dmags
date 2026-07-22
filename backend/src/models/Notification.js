const mongoose = require("mongoose");

/** In-app notification for a single user within a tenant. */
const notificationSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true, index: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    type: { type: String, required: true },
    title: { type: String, required: true, trim: true },
    body: { type: String, trim: true, default: "" },
    link: { type: String, trim: true, default: "" },
    readAt: { type: Date, default: null }
  },
  { timestamps: true }
);

notificationSchema.index({ companyId: 1, userId: 1, readAt: 1, createdAt: -1 });
// Auto-expire read/old notifications after 90 days.
notificationSchema.index({ createdAt: 1 }, { expireAfterSeconds: 90 * 24 * 60 * 60 });

module.exports = mongoose.model("Notification", notificationSchema);
