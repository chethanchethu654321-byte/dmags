const bcrypt = require("bcryptjs");
const crypto = require("crypto");
const mongoose = require("mongoose");
const Candidate = require("../models/Candidate");
const User = require("../models/User");
const Employee = require("../models/Employee");
const OfferLetter = require("../models/OfferLetter");
const PipelineEntry = require("../models/PipelineEntry");
const { releaseCapacity } = require("../services/planLimits");
const { revokeAllUserSessions } = require("../services/authSessions");
const { recordAudit } = require("../services/auditService");

const EMPLOYMENT_TYPES = ["Permanent", "Contract", "C2H", "Intern", "Consultant"];

const validateNewUserPassword = (password) => {
  if (typeof password !== "string" || password.length < 12) {
    return "password must be a string of at least 12 characters";
  }
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    return "password must include at least one letter and one number";
  }
  return null;
};

const normalizeStaffingMeta = (raw) => {
  if (!raw || typeof raw !== "object") return undefined;
  const m = {
    clientCompany: String(raw.clientCompany || "").trim(),
    vendorCompany: String(raw.vendorCompany || "").trim(),
    deploymentStatus: String(raw.deploymentStatus || "").trim(),
    contractStart: raw.contractStart ? String(raw.contractStart).trim() : "",
    contractEnd: raw.contractEnd ? String(raw.contractEnd).trim() : "",
    billingRate: raw.billingRate != null && raw.billingRate !== "" ? raw.billingRate : undefined,
    payoutSalary: raw.payoutSalary != null && raw.payoutSalary !== "" ? raw.payoutSalary : undefined,
    marginNote: String(raw.marginNote || "").trim(),
    workLocation: String(raw.workLocation || "").trim(),
    reportingContact: String(raw.reportingContact || "").trim()
  };
  const hasAny = Object.values(m).some((v) => v !== undefined && v !== "");
  return hasAny ? m : undefined;
};

const resolveEmploymentType = (value) => (EMPLOYMENT_TYPES.includes(value) ? value : "Permanent");

const convertCandidateToEmployee = async (req, res) => {
  const session = await mongoose.startSession();
  try {
    const {
      candidateId,
      employeeCode,
      designation,
      department,
      joinDate,
      salary,
      email,
      password,
      employmentType,
      staffingMeta
    } = req.body;
    if (!candidateId || !employeeCode || !joinDate) {
      return res.status(400).json({ message: "candidateId, employeeCode and joinDate are required" });
    }

    const hasProvidedPassword = typeof password === "string" && password.trim().length > 0;
    const resolvedPassword = hasProvidedPassword
      ? password.trim()
      : `${crypto.randomBytes(18).toString("base64url")}Aa0`;
    const generatedPassword = !hasProvidedPassword;

    const pwdError = validateNewUserPassword(resolvedPassword);
    if (pwdError) {
      return res.status(400).json({ message: pwdError });
    }

    const et = resolveEmploymentType(employmentType);
    const meta = normalizeStaffingMeta(staffingMeta);

    let createdEmployee = null;
    await session.withTransaction(async () => {
      const candidate = await Candidate.findOne({ _id: candidateId, companyId: req.user.companyId }).session(session);
      if (!candidate) throw new Error("Candidate not found");
      if (candidate.stage === "Hired") throw new Error("Candidate already hired");
      if (candidate.stage === "Rejected") throw new Error("Cannot convert: candidate is in the Rejected stage");

      // Workflow integrity (TOS-004): a declined most-recent offer blocks conversion.
      const latestOffer = await OfferLetter.findOne({ companyId: req.user.companyId, candidateId })
        .sort({ updatedAt: -1 })
        .session(session);
      if (latestOffer && latestOffer.status === "Declined") {
        throw new Error("Cannot convert: the candidate's most recent offer was declined");
      }

      const existingEmployee = await Employee.findOne({
        companyId: req.user.companyId,
        candidateId
      }).session(session);
      if (existingEmployee) throw new Error("Candidate already converted");

      const codeTaken = await Employee.findOne({ companyId: req.user.companyId, employeeCode }).session(session);
      if (codeTaken) throw new Error("Employee code already in use");

      const targetEmail = String(email || candidate.email).toLowerCase().trim();
      const emailUser = await User.findOne({ companyId: req.user.companyId, email: targetEmail }).session(session);
      if (emailUser) throw new Error("User with this email already exists in tenant");

      const hashed = await bcrypt.hash(resolvedPassword, 10);
      const users = await User.create(
        [
          {
            companyId: req.user.companyId,
            name: candidate.fullName,
            email: targetEmail,
            password: hashed,
            role: "Employee"
          }
        ],
        { session }
      );

      const employees = await Employee.create(
        [
          {
            companyId: req.user.companyId,
            userId: users[0]._id,
            candidateId: candidate._id,
            employeeCode,
            designation,
            department,
            joinDate,
            salary: Number(salary) || 0,
            employmentType: et,
            staffingMeta: meta
          }
        ],
        { session }
      );

      const prevStage = candidate.stage;
      candidate.stage = "Hired";
      await candidate.save({ session });
      // Log the Hired transition so metrics (time-to-hire, hires counted) reflect
      // the conversion; convert set the stage directly and bypassed the pipeline
      // log, so metrics never saw converted hires (P2-003).
      await PipelineEntry.create([{ companyId: req.user.companyId, candidateId: candidate._id, fromStage: prevStage, toStage: "Hired", note: "Converted to employee", movedBy: req.user.userId }], { session });
      createdEmployee = employees[0];
    });

    const plain = createdEmployee.toObject ? createdEmployee.toObject() : { ...createdEmployee };
    // Audit the hire — employee creation was previously unaudited while offboard
    // was, an asymmetry for a compliance-focused HRIS (P2-002).
    await recordAudit({
      companyId: req.user.companyId,
      actorUserId: req.user.userId,
      action: "employee.created",
      resourceType: "Employee",
      resourceId: createdEmployee._id,
      metadata: { via: "convert", employeeCode: plain.employeeCode },
      req
    });
    if (generatedPassword) {
      return res.status(201).json({
        ...plain,
        initialPassword: resolvedPassword,
        initialPasswordNote:
          "Share this password securely with the new hire; it is not stored in plaintext and cannot be retrieved again."
      });
    }
    return res.status(201).json(plain);
  } catch (error) {
    const message = error.message || "Failed to convert candidate";
    const statusCode = /not found/i.test(message) ? 404 : /already|in use|cannot convert/i.test(message) ? 409 : 500;
    return res.status(statusCode).json({ message });
  } finally {
    await session.endSession();
  }
};

const createEmployeeManual = async (req, res) => {
  const session = await mongoose.startSession();
  try {
    const {
      fullName,
      email,
      password,
      employeeCode,
      designation,
      department,
      joinDate,
      salary,
      employmentType,
      staffingMeta
    } = req.body;

    if (!fullName || !email || !employeeCode || !joinDate) {
      return res.status(400).json({ message: "fullName, email, employeeCode and joinDate are required" });
    }

    const hasProvidedPassword = typeof password === "string" && password.trim().length > 0;
    const resolvedPassword = hasProvidedPassword
      ? password.trim()
      : `${crypto.randomBytes(18).toString("base64url")}Aa0`;
    const generatedPassword = !hasProvidedPassword;

    const pwdError = validateNewUserPassword(resolvedPassword);
    if (pwdError) {
      return res.status(400).json({ message: pwdError });
    }

    const et = resolveEmploymentType(employmentType);
    const meta = normalizeStaffingMeta(staffingMeta);
    const emailNorm = String(email).toLowerCase().trim();
    const nameTrim = String(fullName).trim();

    let createdEmployee = null;
    await session.withTransaction(async () => {
      const codeTaken = await Employee.findOne({ companyId: req.user.companyId, employeeCode }).session(session);
      if (codeTaken) throw new Error("Employee code already in use");

      const emailUser = await User.findOne({ companyId: req.user.companyId, email: emailNorm }).session(session);
      if (emailUser) throw new Error("User with this email already exists in tenant");

      const hashed = await bcrypt.hash(resolvedPassword, 10);
      const users = await User.create(
        [
          {
            companyId: req.user.companyId,
            name: nameTrim,
            email: emailNorm,
            password: hashed,
            role: "Employee"
          }
        ],
        { session }
      );

      const employees = await Employee.create(
        [
          {
            companyId: req.user.companyId,
            userId: users[0]._id,
            employeeCode,
            designation,
            department,
            joinDate,
            salary: Number(salary) || 0,
            employmentType: et,
            staffingMeta: meta
          }
        ],
        { session }
      );
      createdEmployee = employees[0];
    });

    const plain = createdEmployee.toObject ? createdEmployee.toObject() : { ...createdEmployee };
    await recordAudit({
      companyId: req.user.companyId,
      actorUserId: req.user.userId,
      action: "employee.created",
      resourceType: "Employee",
      resourceId: createdEmployee._id,
      metadata: { via: "manual", employeeCode: plain.employeeCode },
      req
    });
    if (generatedPassword) {
      return res.status(201).json({
        ...plain,
        initialPassword: resolvedPassword,
        initialPasswordNote:
          "Share this password securely with the new hire; it is not stored in plaintext and cannot be retrieved again."
      });
    }
    return res.status(201).json(plain);
  } catch (error) {
    const message = error.message || "Failed to create employee";
    const statusCode = /in use|already exists/i.test(message) ? 409 : 500;
    return res.status(statusCode).json({ message });
  } finally {
    await session.endSession();
  }
};

const bulkCreateEmployees = async (req, res) => {
  const rows = Array.isArray(req.body.employees) ? req.body.employees : [];
  if (!rows.length) {
    return res.status(400).json({ message: "employees array is required" });
  }

  const result = { created: 0, skipped: 0, errors: [] };

  for (const row of rows) {
    const session = await mongoose.startSession();
    try {
      const {
        fullName,
        email,
        password,
        employeeCode,
        designation,
        department,
        joinDate,
        salary,
        employmentType,
        staffingMeta
      } = row || {};

      if (!fullName || !email || !employeeCode || !joinDate) {
        result.skipped += 1;
        result.errors.push({ row, reason: "fullName, email, employeeCode and joinDate are required" });
        continue;
      }

      const hasProvidedPassword = typeof password === "string" && password.trim().length > 0;
      const resolvedPassword = hasProvidedPassword
        ? password.trim()
        : `${crypto.randomBytes(18).toString("base64url")}Aa0`;

      const pwdError = validateNewUserPassword(resolvedPassword);
      if (pwdError) {
        result.skipped += 1;
        result.errors.push({ row, reason: pwdError });
        continue;
      }

      const et = resolveEmploymentType(employmentType);
      const meta = normalizeStaffingMeta(staffingMeta);
      const emailNorm = String(email).toLowerCase().trim();
      const nameTrim = String(fullName).trim();

      await session.withTransaction(async () => {
        const codeTaken = await Employee.findOne({ companyId: req.user.companyId, employeeCode }).session(session);
        if (codeTaken) throw new Error("Employee code already in use");

        const emailUser = await User.findOne({ companyId: req.user.companyId, email: emailNorm }).session(session);
        if (emailUser) throw new Error("User with this email already exists in tenant");

        const hashed = await bcrypt.hash(resolvedPassword, 10);
        const users = await User.create(
          [
            {
              companyId: req.user.companyId,
              name: nameTrim,
              email: emailNorm,
              password: hashed,
              role: "Employee"
            }
          ],
          { session }
        );

        await Employee.create(
          [
            {
              companyId: req.user.companyId,
              userId: users[0]._id,
              employeeCode,
              designation,
              department,
              joinDate,
              salary: Number(salary) || 0,
              employmentType: et,
              staffingMeta: meta
            }
          ],
          { session }
        );
      });
      result.created += 1;
    } catch (error) {
      result.skipped += 1;
      result.errors.push({ row, reason: error.message || "Failed" });
    } finally {
      await session.endSession();
    }
  }

  // Release seats reserved for skipped rows; keeps the atomic counter aligned (TOS-003).
  if (req.planReservation && req.planReservation.enforced) {
    const unused = req.planReservation.amount - result.created;
    if (unused > 0) await releaseCapacity(req.user.companyId, "users", unused);
  }

  return res.json(result);
};

const listEmployees = async (req, res) => {
  const { role } = req.user;
  if (role === "Recruiter") {
    return res.status(403).json({ message: "Forbidden" });
  }

  const page = Math.max(Number(req.query.page) || 1, 1);
  const limit = Math.min(Math.max(Number(req.query.limit) || 20, 1), 100);
  const skip = (page - 1) * limit;

  const baseFilter = { companyId: req.user.companyId };
  if (role === "Employee") {
    const self = await Employee.findOne({ companyId: req.user.companyId, userId: req.user.userId })
      .select("_id")
      .lean();
    if (!self) {
      return res.json({ page: 1, limit, data: [] });
    }
    baseFilter._id = self._id;
  } else if (role !== "Admin" && role !== "HR") {
    return res.status(403).json({ message: "Forbidden" });
  }

  // Active directory hides exited employees unless includeExited=true.
  if (role !== "Employee" && String(req.query.includeExited) !== "true") {
    baseFilter.status = { $ne: "Exited" };
  }

  const [employees, total] = await Promise.all([
    Employee.find(baseFilter).populate("userId", "name email role").sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    Employee.countDocuments(baseFilter)
  ]);
  return res.json({ page, limit, total, data: employees });
};

const offboardEmployee = async (req, res) => {
  const { exitType, exitReason, exitDate } = req.body || {};
  const employee = await Employee.findOne({ _id: req.params.id, companyId: req.user.companyId });
  if (!employee) return res.status(404).json({ message: "Employee not found in this tenant" });
  if (employee.status === "Exited") return res.status(409).json({ message: "Employee is already offboarded" });

  employee.status = "Exited";
  employee.exitDate = exitDate ? new Date(exitDate) : new Date();
  if (exitType) employee.exitType = exitType;
  if (exitReason) employee.exitReason = String(exitReason).trim();
  await employee.save();

  // Disable the login, kill active sessions, and reclaim the seat (TOS-005).
  await User.updateOne({ _id: employee.userId, companyId: req.user.companyId }, { $set: { disabledAt: new Date() } });
  await revokeAllUserSessions(employee.userId);
  await releaseCapacity(req.user.companyId, "users", 1);

  await recordAudit({
    companyId: req.user.companyId,
    actorUserId: req.user.userId,
    action: "employee.offboarded",
    resourceType: "Employee",
    resourceId: employee._id,
    metadata: { exitType: employee.exitType, exitDate: employee.exitDate },
    req
  });
  return res.json({ message: "Employee offboarded; login disabled and seat reclaimed.", employee });
};

const setEmployeeManager = async (req, res) => {
  const { managerId } = req.body || {};
  const employee = await Employee.findOne({ _id: req.params.id, companyId: req.user.companyId });
  if (!employee) return res.status(404).json({ message: "Employee not found in this tenant" });
  if (managerId) {
    if (String(managerId) === String(employee._id)) {
      return res.status(400).json({ message: "An employee cannot report to themselves" });
    }
    const manager = await Employee.findOne({ _id: managerId, companyId: req.user.companyId }).select("_id").lean();
    if (!manager) return res.status(404).json({ message: "Manager not found in this tenant" });
    employee.managerId = managerId;
  } else {
    employee.managerId = undefined;
  }
  await employee.save();
  return res.json({ id: employee._id, managerId: employee.managerId || null });
};

const getDirectReports = async (req, res) => {
  const reports = await Employee.find({ companyId: req.user.companyId, managerId: req.params.id, status: { $ne: "Exited" } })
    .populate("userId", "name email")
    .select("employeeCode designation department userId")
    .lean();
  return res.json({ data: reports });
};

module.exports = {
  convertCandidateToEmployee,
  createEmployeeManual,
  bulkCreateEmployees,
  listEmployees,
  offboardEmployee,
  setEmployeeManager,
  getDirectReports
};
