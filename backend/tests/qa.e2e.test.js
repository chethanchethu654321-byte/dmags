const request = require("supertest");
const bcrypt = require("bcryptjs");
const app = require("../src/app");
const Company = require("../src/models/Company");
const User = require("../src/models/User");
const Job = require("../src/models/Job");
const Candidate = require("../src/models/Candidate");
const Employee = require("../src/models/Employee");
const Attendance = require("../src/models/Attendance");
const LeaveBalance = require("../src/models/LeaveBalance");
const AppraisalCycle = require("../src/models/AppraisalCycle");
const PayrollComponent = require("../src/models/PayrollComponent");
const { connectTestDb, clearTestDb, closeTestDb } = require("./helpers/testDb");

const authHeader = (token) => ({ Authorization: `Bearer ${token}` });

describe("TalentOS backend QA suite", () => {
  beforeAll(async () => {
    process.env.JWT_SECRET = "qa-secret";
    await connectTestDb();
  });

  afterEach(async () => {
    await clearTestDb();
  });

  afterAll(async () => {
    await closeTestDb();
  });

  it("enforces multi-tenant isolation and prevents cross-tenant references", async () => {
    const regA = await request(app).post("/api/auth/register-company-admin").send({
      companyName: "Company A",
      adminName: "Admin A",
      email: "admin@shared.com",
      password: "Password123!"
    });
    expect(regA.status).toBe(201);

    const regB = await request(app).post("/api/auth/register-company-admin").send({
      companyName: "Company B",
      adminName: "Admin B",
      email: "admin@shared.com",
      password: "Password123!"
    });
    expect(regB.status).toBe(201);

    const tokenA = regA.body.token;
    const tokenB = regB.body.token;

    const createJobInB = await request(app)
      .post("/api/jobs")
      .set(authHeader(tokenB))
      .send({ title: "B Job", description: "Job B", department: "Eng" });
    expect(createJobInB.status).toBe(201);

    const foreignCandidate = await request(app)
      .post("/api/candidates")
      .set(authHeader(tokenA))
      .send({
        jobId: createJobInB.body._id,
        fullName: "Foreign Candidate",
        email: "foreign@candidate.com",
        phone: "9999999999",
        skills: ["Node"],
        experienceYears: 2
      });
    expect(foreignCandidate.status).toBe(404);
  });

  it("handles authentication failures correctly (401/400)", async () => {
    const reg = await request(app).post("/api/auth/register-company-admin").send({
      companyName: "Auth Co",
      adminName: "Admin",
      email: "admin@auth.com",
      password: "Password123!"
    });
    const companyId = reg.body.user.companyId;

    const noToken = await request(app).get("/api/company/profile");
    expect(noToken.status).toBe(401);

    const invalidToken = await request(app)
      .get("/api/company/profile")
      .set(authHeader("invalid-token-value"));
    expect(invalidToken.status).toBe(401);

    const singleWorkspaceLogin = await request(app).post("/api/auth/login").send({
      email: "admin@auth.com",
      password: "Password123!"
    });
    expect(singleWorkspaceLogin.status).toBe(200);

    const regDup = await request(app).post("/api/auth/register-company-admin").send({
      companyName: "Auth Co Parallel",
      adminName: "Admin Two",
      email: "admin@auth.com",
      password: "Password123!"
    });
    expect(regDup.status).toBe(201);

    const ambiguousLogin = await request(app).post("/api/auth/login").send({
      email: "admin@auth.com",
      password: "Password123!"
    });
    expect(ambiguousLogin.status).toBe(400);

    const validLogin = await request(app).post("/api/auth/login").send({
      email: "admin@auth.com",
      password: "Password123!",
      companyId
    });
    expect(validLogin.status).toBe(200);
  });

  it("returns safe API errors and avoids unexpected 500 for invalid identifiers", async () => {
    const reg = await request(app).post("/api/auth/register-company-admin").send({
      companyName: "Error Co",
      adminName: "Admin",
      email: "admin@error.com",
      password: "Password123!"
    });
    const token = reg.body.token;

    const invalidIdResponse = await request(app)
      .get("/api/pipeline/not-a-valid-object-id/logs")
      .set(authHeader(token));

    expect([400, 404]).toContain(invalidIdResponse.status);
    expect(invalidIdResponse.status).not.toBe(500);
  });

  it("blocks candidate duplication edge cases", async () => {
    const reg = await request(app).post("/api/auth/register-company-admin").send({
      companyName: "Candidate Co",
      adminName: "Admin",
      email: "admin@candidate.com",
      password: "Password123!"
    });
    const token = reg.body.token;

    const job = await request(app)
      .post("/api/jobs")
      .set(authHeader(token))
      .send({ title: "Backend Engineer", description: "Build APIs", department: "Tech" });
    expect(job.status).toBe(201);

    const first = await request(app)
      .post("/api/candidates")
      .set(authHeader(token))
      .send({
        jobId: job.body._id,
        fullName: "Jane Doe",
        email: "jane@doe.com",
        phone: "8888888888",
        skills: ["Node", "MongoDB"],
        experienceYears: 3
      });
    expect(first.status).toBe(201);

    const duplicateEmailSameJob = await request(app)
      .post("/api/candidates")
      .set(authHeader(token))
      .send({
        jobId: job.body._id,
        fullName: "Jane Doe 2",
        email: "jane@doe.com",
        phone: "7777777777",
        skills: ["Node"],
        experienceYears: 2
      });
    expect(duplicateEmailSameJob.status).toBe(409);

    const duplicatePhoneTenant = await request(app)
      .post("/api/candidates")
      .set(authHeader(token))
      .send({
        jobId: job.body._id,
        fullName: "Jane Phone",
        email: "jane+2@doe.com",
        phone: "8888888888",
        skills: ["Node"],
        experienceYears: 2
      });
    expect(duplicatePhoneTenant.status).toBe(409);
  });

  it("keeps candidate to employee conversion consistent and idempotent", async () => {
    const reg = await request(app).post("/api/auth/register-company-admin").send({
      companyName: "Convert Co",
      adminName: "Admin",
      email: "admin@convert.com",
      password: "Password123!"
    });
    const token = reg.body.token;

    const job = await request(app)
      .post("/api/jobs")
      .set(authHeader(token))
      .send({ title: "HR", description: "Hiring", department: "People" });
    expect(job.status).toBe(201);

    const candidateRes = await request(app)
      .post("/api/candidates")
      .set(authHeader(token))
      .send({
        jobId: job.body._id,
        fullName: "Candidate One",
        email: "candidate@one.com",
        phone: "5555555555",
        skills: ["Communication"],
        experienceYears: 4
      });
    expect(candidateRes.status).toBe(201);

    const convert = await request(app)
      .post("/api/employees/convert")
      .set(authHeader(token))
      .send({
        candidateId: candidateRes.body._id,
        employeeCode: "EMP-001",
        designation: "HR Associate",
        department: "People",
        joinDate: "2026-04-01",
        salary: 50000,
        password: "Password123!"
      });
    expect(convert.status).toBe(201);

    const convertAgain = await request(app)
      .post("/api/employees/convert")
      .set(authHeader(token))
      .send({
        candidateId: candidateRes.body._id,
        employeeCode: "EMP-001B",
        designation: "HR Associate",
        department: "People",
        joinDate: "2026-04-01",
        salary: 50000,
        password: "Password123!"
      });
    expect(convertAgain.status).toBe(409);

    const candidates = await Candidate.find({ email: "candidate@one.com" });
    const employees = await Employee.find({ candidateId: candidateRes.body._id });
    expect(candidates[0].stage).toBe("Hired");
    expect(employees).toHaveLength(1);
  });

  it("calculates payroll accurately and rejects invalid inputs", async () => {
    const reg = await request(app).post("/api/auth/register-company-admin").send({
      companyName: "Payroll Co",
      adminName: "Admin",
      email: "admin@payroll.com",
      password: "Password123!"
    });
    const token = reg.body.token;

    const company = await Company.findById(reg.body.user.companyId).lean();
    const user = await User.create({
      companyId: company._id,
      name: "Payroll Employee",
      email: "employee@payroll.com",
      password: "hashed",
      role: "Employee"
    });
    const employee = await Employee.create({
      companyId: company._id,
      userId: user._id,
      employeeCode: "EMP-PR-1",
      joinDate: new Date("2026-04-01"),
      salary: 60000
    });

    // Basic payroll merged into statutory: run via the statutory endpoint.
    const payroll = await request(app)
      .post("/api/payroll/statutory/run")
      .set(authHeader(token))
      .send({ employeeId: employee._id.toString(), month: "2026-04", monthlyCtc: 60000 });
    expect(payroll.status).toBe(200);
    expect(payroll.body.payslip.netPay).toBeGreaterThan(0);
    expect(payroll.body.payslip.ctcMonthly).toBeGreaterThan(0);

    const invalid = await request(app)
      .post("/api/payroll/statutory/run")
      .set(authHeader(token))
      .send({ employeeId: employee._id.toString(), month: "2026-13", monthlyCtc: 60000 });
    expect(invalid.status).toBe(400);
  });

  it("enforces leave balance correctly", async () => {
    const reg = await request(app).post("/api/auth/register-company-admin").send({
      companyName: "Leave Co",
      adminName: "Admin",
      email: "admin@leave.com",
      password: "Password123!"
    });
    const token = reg.body.token;
    const companyId = reg.body.user.companyId;

    const user = await User.create({
      companyId,
      name: "Leave Employee",
      email: "employee@leave.com",
      password: "hashed",
      role: "Employee"
    });
    const employee = await Employee.create({
      companyId,
      userId: user._id,
      employeeCode: "EMP-LV-1",
      joinDate: new Date("2026-01-01"),
      salary: 40000
    });

    const leave1 = await request(app)
      .post("/api/leaves")
      .set(authHeader(token))
      .send({
        employeeId: employee._id.toString(),
        leaveType: "Annual",
        fromDate: "2026-04-01",
        toDate: "2026-04-10",
        reason: "Vacation"
      });
    expect(leave1.status).toBe(201);

    const approve1 = await request(app)
      .put(`/api/leaves/${leave1.body._id}/status`)
      .set(authHeader(token))
      .send({ status: "Approved" });
    expect(approve1.status).toBe(200);

    const leave2 = await request(app)
      .post("/api/leaves")
      .set(authHeader(token))
      .send({
        employeeId: employee._id.toString(),
        leaveType: "Annual",
        fromDate: "2026-04-13",
        toDate: "2026-04-24",
        reason: "More Vacation"
      });
    expect(leave2.status).toBe(201);

    const approve2 = await request(app)
      .put(`/api/leaves/${leave2.body._id}/status`)
      .set(authHeader(token))
      .send({ status: "Approved" });
    expect(approve2.status).toBe(409);

    const balance = await LeaveBalance.findOne({
      companyId,
      employeeId: employee._id,
      leaveType: "Annual",
      year: 2026
    });
    // leave1 = 8 working days approved; leave2 exceeded balance (409, not deducted).
    expect(balance.used).toBe(8);
  });

  it("tracks attendance reliably with normalized dates and upsert behavior", async () => {
    const reg = await request(app).post("/api/auth/register-company-admin").send({
      companyName: "Attendance Co",
      adminName: "Admin",
      email: "admin@attendance.com",
      password: "Password123!"
    });
    const token = reg.body.token;
    const companyId = reg.body.user.companyId;

    const user = await User.create({
      companyId,
      name: "Attendance Employee",
      email: "employee@attendance.com",
      password: "hashed",
      role: "Employee"
    });
    const employee = await Employee.create({
      companyId,
      userId: user._id,
      employeeCode: "EMP-AT-1",
      joinDate: new Date("2026-01-01"),
      salary: 30000
    });

    const first = await request(app)
      .post("/api/attendance")
      .set(authHeader(token))
      .send({
        employeeId: employee._id.toString(),
        date: "2026-04-20T10:35:00.000Z",
        status: "Present",
        checkIn: "09:00",
        checkOut: "18:00"
      });
    expect(first.status).toBe(200);

    const second = await request(app)
      .post("/api/attendance")
      .set(authHeader(token))
      .send({
        employeeId: employee._id.toString(),
        date: "2026-04-20",
        status: "WFH",
        checkIn: "09:30",
        checkOut: "17:30"
      });
    expect(second.status).toBe(200);

    const all = await Attendance.find({ companyId, employeeId: employee._id });
    expect(all).toHaveLength(1);
    expect(all[0].status).toBe("WFH");
  });

  it("rejects invalid pipeline transitions and allows valid moves", async () => {
    const reg = await request(app).post("/api/auth/register-company-admin").send({
      companyName: "Pipeline Co",
      adminName: "Admin",
      email: "admin@pipeline.com",
      password: "Password123!"
    });
    const token = reg.body.token;
    const job = await request(app)
      .post("/api/jobs")
      .set(authHeader(token))
      .send({ title: "Eng", description: "Build software with node and react", department: "Eng" });
    const cand = await request(app)
      .post("/api/candidates")
      .set(authHeader(token))
      .send({
        jobId: job.body._id,
        fullName: "Mover",
        email: "mover@test.com",
        phone: "1111111111",
        skills: ["node", "react"],
        experienceYears: 2
      });
    const bad = await request(app)
      .post("/api/pipeline/move")
      .set(authHeader(token))
      .send({ candidateId: cand.body._id, toStage: "Hired", note: "skip" });
    expect(bad.status).toBe(400);

    const ok = await request(app)
      .post("/api/pipeline/move")
      .set(authHeader(token))
      .send({ candidateId: cand.body._id, toStage: "Screening", note: "ok" });
    expect(ok.status).toBe(200);
  });

  it("blocks overlapping interview schedules for interviewer and candidate", async () => {
    const reg = await request(app).post("/api/auth/register-company-admin").send({
      companyName: "Interview Co",
      adminName: "Admin",
      email: "admin@interview.com",
      password: "Password123!"
    });
    const token = reg.body.token;
    const interviewerId = reg.body.user.id;
    const job = await request(app)
      .post("/api/jobs")
      .set(authHeader(token))
      .send({ title: "Role", description: "Desc", department: "Eng" });
    const cand = await request(app)
      .post("/api/candidates")
      .set(authHeader(token))
      .send({
        jobId: job.body._id,
        fullName: "Intv",
        email: "intv@test.com",
        phone: "2222222222",
        skills: ["node"],
        experienceYears: 1
      });
    const slot = "2026-06-15T10:00:00.000Z";
    const first = await request(app)
      .post("/api/interviews")
      .set(authHeader(token))
      .send({
        candidateId: cand.body._id,
        jobId: job.body._id,
        interviewerId,
        scheduledAt: slot,
        durationMinutes: 60,
        mode: "Virtual"
      });
    expect(first.status).toBe(201);

    const dupInterviewer = await request(app)
      .post("/api/interviews")
      .set(authHeader(token))
      .send({
        candidateId: cand.body._id,
        jobId: job.body._id,
        interviewerId,
        scheduledAt: "2026-06-15T10:30:00.000Z",
        durationMinutes: 60,
        mode: "Virtual"
      });
    expect(dupInterviewer.status).toBe(409);

    const interviewer2 = await User.create({
      companyId: reg.body.user.companyId,
      name: "Interviewer Two",
      email: "i2@interviewco.com",
      password: "hashed",
      role: "Recruiter"
    });
    const dupCandidate = await request(app)
      .post("/api/interviews")
      .set(authHeader(token))
      .send({
        candidateId: cand.body._id,
        jobId: job.body._id,
        interviewerId: interviewer2._id.toString(),
        scheduledAt: "2026-06-15T10:30:00.000Z",
        durationMinutes: 60,
        mode: "Virtual"
      });
    expect(dupCandidate.status).toBe(409);
  });

  it("rolls variable payroll components into net pay", async () => {
    const reg = await request(app).post("/api/auth/register-company-admin").send({
      companyName: "Payroll Rollup Co",
      adminName: "Admin",
      email: "admin@rollup.com",
      password: "Password123!"
    });
    const token = reg.body.token;
    const company = await Company.findById(reg.body.user.companyId).lean();
    const user = await User.create({
      companyId: company._id,
      name: "Rollup Emp",
      email: "rollup@emp.com",
      password: "hashed",
      role: "Employee"
    });
    const employee = await Employee.create({
      companyId: company._id,
      userId: user._id,
      employeeCode: "EMP-RU-1",
      joinDate: new Date("2026-05-01"),
      salary: 50000
    });
    await PayrollComponent.create({
      companyId: company._id,
      employeeId: employee._id,
      month: "2026-05",
      name: "Shift Allowance",
      componentType: "Earning",
      amount: 1500,
      isVariable: true
    });
    // Merged: the earning component flows into the statutory payslip as a
    // variable earning that increases net pay.
    const payroll = await request(app)
      .post("/api/payroll/statutory/run")
      .set(authHeader(token))
      .send({ employeeId: employee._id.toString(), month: "2026-05", monthlyCtc: 50000 });
    expect(payroll.status).toBe(200);
    expect(payroll.body.payslip.earnings.variableEarnings).toBe(1500);
  });

  it("returns analytics meta when date range query is applied", async () => {
    const reg = await request(app).post("/api/auth/register-company-admin").send({
      companyName: "Analytics Co",
      adminName: "Admin",
      email: "admin@analytics.com",
      password: "Password123!"
    });
    const token = reg.body.token;
    const from = encodeURIComponent(new Date("2026-01-01").toISOString());
    const to = encodeURIComponent(new Date("2026-12-31").toISOString());
    const res = await request(app).get(`/api/analytics/dashboard?from=${from}&to=${to}`).set(authHeader(token));
    expect(res.status).toBe(200);
    expect(res.body.meta.dateRangeApplied).toBe(true);
    expect(res.body.meta.headcountDefinition).toBeTruthy();
  });

  it("blocks ratings when appraisal cycle is not Active", async () => {
    const reg = await request(app).post("/api/auth/register-company-admin").send({
      companyName: "Perf Co",
      adminName: "Admin",
      email: "admin@perf.com",
      password: "Password123!"
    });
    const token = reg.body.token;
    const companyId = reg.body.user.companyId;
    const user = await User.create({
      companyId,
      name: "Rated Emp",
      email: "rated@emp.com",
      password: "hashed",
      role: "Employee"
    });
    const employee = await Employee.create({
      companyId,
      userId: user._id,
      employeeCode: "EMP-RT-1",
      joinDate: new Date("2026-01-01"),
      salary: 40000
    });
    const cycle = await AppraisalCycle.create({
      companyId,
      name: "FY Plan",
      startDate: new Date("2026-01-01"),
      endDate: new Date("2026-12-31"),
      status: "Planned"
    });
    const blocked = await request(app)
      .post("/api/performance/ratings")
      .set(authHeader(token))
      .send({
        cycleId: cycle._id.toString(),
        employeeId: employee._id.toString(),
        score: 4,
        feedback: "Good"
      });
    expect(blocked.status).toBe(403);
  });

  it("restricts GET /api/jobs to Admin, HR, and Recruiter only", async () => {
    const reg = await request(app).post("/api/auth/register-company-admin").send({
      companyName: "Jobs Auth Co",
      adminName: "Admin",
      email: "admin@jobsauth.com",
      password: "Password123!"
    });
    expect(reg.status).toBe(201);
    const adminToken = reg.body.token;
    const companyId = reg.body.user.companyId;

    const jobRes = await request(app)
      .post("/api/jobs")
      .set(authHeader(adminToken))
      .send({ title: "Engineer", description: "Build APIs", department: "Eng" });
    expect(jobRes.status).toBe(201);

    const hashed = await bcrypt.hash("Password123!", 10);
    await User.create({
      companyId,
      name: "Job Employee",
      email: "emp@jobsauth.com",
      password: hashed,
      role: "Employee"
    });

    const employeeLogin = await request(app).post("/api/auth/login").send({
      email: "emp@jobsauth.com",
      password: "Password123!",
      companyId
    });
    expect(employeeLogin.status).toBe(200);
    const employeeToken = employeeLogin.body.token;

    const employeeList = await request(app).get("/api/jobs").set(authHeader(employeeToken));
    expect(employeeList.status).toBe(403);
    expect(employeeList.body.message).toBe("Forbidden");

    const adminList = await request(app).get("/api/jobs").set(authHeader(adminToken));
    expect(adminList.status).toBe(200);
    expect(adminList.body).toHaveProperty("page");
    expect(adminList.body).toHaveProperty("limit");
    expect(adminList.body).toHaveProperty("data");
    expect(Array.isArray(adminList.body.data)).toBe(true);
  });
});
