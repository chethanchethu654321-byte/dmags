const bcrypt = require("bcryptjs");
const crypto = require("crypto");
const mongoose = require("mongoose");
const Candidate = require("../models/Candidate");
const User = require("../models/User");
const Employee = require("../models/Employee");

const validateNewUserPassword = (password) => {
  if (typeof password !== "string" || password.length < 12) {
    return "password must be a string of at least 12 characters";
  }
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    return "password must include at least one letter and one number";
  }
  return null;
};

const convertCandidateToEmployee = async (req, res) => {
  const session = await mongoose.startSession();
  try {
    const { candidateId, employeeCode, designation, department, joinDate, salary, email, password } = req.body;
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

    let createdEmployee = null;
    await session.withTransaction(async () => {
      const candidate = await Candidate.findOne({ _id: candidateId, companyId: req.user.companyId }).session(session);
      if (!candidate) throw new Error("Candidate not found");
      if (candidate.stage === "Hired") throw new Error("Candidate already hired");

      const existingEmployee = await Employee.findOne({
        companyId: req.user.companyId,
        candidateId
      }).session(session);
      if (existingEmployee) throw new Error("Candidate already converted");

      const hashed = await bcrypt.hash(resolvedPassword, 10);
      const users = await User.create(
        [
          {
            companyId: req.user.companyId,
            name: candidate.fullName,
            email: String(email || candidate.email).toLowerCase().trim(),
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
            salary
          }
        ],
        { session }
      );

      candidate.stage = "Hired";
      await candidate.save({ session });
      createdEmployee = employees[0];
    });

    const plain = createdEmployee.toObject ? createdEmployee.toObject() : { ...createdEmployee };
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
    const statusCode = /not found/i.test(message) ? 404 : /already/i.test(message) ? 409 : 500;
    return res.status(statusCode).json({ message });
  } finally {
    await session.endSession();
  }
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

  const employees = await Employee.find(baseFilter)
    .populate("userId", "name email role")
    .sort({ createdAt: -1 })
    .skip(skip)
    .limit(limit)
    .lean();
  return res.json({ page, limit, data: employees });
};

module.exports = {
  convertCandidateToEmployee,
  listEmployees
};
