const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const User = require("../models/User");

/** Maps an internal User to a SCIM 2.0 User resource. */
const toScim = (u) => ({
  schemas: ["urn:ietf:params:scim:schemas:core:2.0:User"],
  id: String(u._id),
  externalId: u.externalId || undefined,
  userName: u.email,
  name: {
    formatted: u.name,
    givenName: (u.name || "").split(" ")[0] || u.name,
    familyName: (u.name || "").split(" ").slice(1).join(" ") || ""
  },
  emails: [{ value: u.email, primary: true }],
  active: !u.disabledAt,
  meta: { resourceType: "User", created: u.createdAt, lastModified: u.updatedAt }
});

const scimError = (res, status, detail) =>
  res.status(status).json({ schemas: ["urn:ietf:params:scim:api:messages:2.0:Error"], status: String(status), detail });

const requireWrite = (req, res) => {
  if (req.apiClient.scope !== "read_write") {
    scimError(res, 403, "This API key lacks read_write scope required for provisioning");
    return false;
  }
  return true;
};

const createUser = async (req, res) => {
  if (!requireWrite(req, res)) return undefined;
  const companyId = req.apiClient.companyId;
  const body = req.body || {};
  const email = String(body.userName || (body.emails && body.emails[0] && body.emails[0].value) || "").toLowerCase().trim();
  if (!email) return scimError(res, 400, "userName (email) is required");
  const name = body.name?.formatted || `${body.name?.givenName || ""} ${body.name?.familyName || ""}`.trim() || email;

  const existing = await User.findOne({ companyId, email }).lean();
  if (existing) return scimError(res, 409, "User already exists");

  // Provisioned users get a random unusable password; they authenticate via SSO
  // or the password-reset flow.
  const password = await bcrypt.hash(crypto.randomBytes(24).toString("hex"), 10);
  const user = await User.create({
    companyId,
    email,
    name,
    password,
    role: "Employee",
    externalId: body.externalId || null,
    disabledAt: body.active === false ? new Date() : null
  });
  return res.status(201).json(toScim(user.toObject()));
};

const listUsers = async (req, res) => {
  const companyId = req.apiClient.companyId;
  const filter = { companyId };
  // Minimal SCIM filter support: userName eq "x"
  const m = /userName eq "([^"]+)"/i.exec(String(req.query.filter || ""));
  if (m) filter.email = m[1].toLowerCase();
  const startIndex = Math.max(Number(req.query.startIndex) || 1, 1);
  const count = Math.min(Math.max(Number(req.query.count) || 100, 1), 200);
  const [users, total] = await Promise.all([
    User.find(filter).skip(startIndex - 1).limit(count).lean(),
    User.countDocuments(filter)
  ]);
  return res.json({
    schemas: ["urn:ietf:params:scim:api:messages:2.0:ListResponse"],
    totalResults: total,
    startIndex,
    itemsPerPage: users.length,
    Resources: users.map(toScim)
  });
};

const getUser = async (req, res) => {
  const user = await User.findOne({ _id: req.params.id, companyId: req.apiClient.companyId }).lean();
  if (!user) return scimError(res, 404, "User not found");
  return res.json(toScim(user));
};

/** PATCH with active:true/false (de/reprovision) — the common IdP deactivation path. */
const patchUser = async (req, res) => {
  if (!requireWrite(req, res)) return undefined;
  const user = await User.findOne({ _id: req.params.id, companyId: req.apiClient.companyId });
  if (!user) return scimError(res, 404, "User not found");

  const ops = (req.body && req.body.Operations) || [];
  for (const op of ops) {
    const path = (op.path || "").toLowerCase();
    if (path === "active" || (op.value && typeof op.value.active === "boolean")) {
      const active = typeof op.value === "boolean" ? op.value : op.value.active;
      user.disabledAt = active ? null : new Date();
    }
  }
  await user.save();
  return res.json(toScim(user.toObject()));
};

const deleteUser = async (req, res) => {
  if (!requireWrite(req, res)) return undefined;
  const user = await User.findOne({ _id: req.params.id, companyId: req.apiClient.companyId });
  if (!user) return scimError(res, 404, "User not found");
  // Deprovision = disable (we retain the record for audit/history).
  user.disabledAt = new Date();
  await user.save();
  return res.status(204).send();
};

module.exports = { createUser, listUsers, getUser, patchUser, deleteUser };
