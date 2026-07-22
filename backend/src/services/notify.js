const Notification = require("../models/Notification");
const User = require("../models/User");

/** Creates one in-app notification. Best-effort; never throws into the caller. */
const notifyUser = async ({ companyId, userId, type, title, body = "", link = "" }) => {
  if (!companyId || !userId) return;
  try {
    await Notification.create({ companyId, userId, type, title, body, link });
  } catch {
    /* notifications must never break the originating action */
  }
};

/** Notifies every Admin/HR user in the tenant (e.g. a new leave request). */
const notifyRole = async ({ companyId, roles = ["Admin", "HR"], type, title, body = "", link = "" }) => {
  try {
    const users = await User.find({ companyId, role: { $in: roles }, disabledAt: null }).select("_id").lean();
    await Notification.insertMany(
      users.map((u) => ({ companyId, userId: u._id, type, title, body, link }))
    );
  } catch {
    /* ignore */
  }
};

module.exports = { notifyUser, notifyRole };
