const request = require("supertest");
const app = require("../src/app");
const User = require("../src/models/User");
const Employee = require("../src/models/Employee");
const Leave = require("../src/models/Leave");
const LeaveBalance = require("../src/models/LeaveBalance");
const { connectTestDb, clearTestDb, closeTestDb } = require("./helpers/testDb");

const authHeader = (token) => ({ Authorization: `Bearer ${token}` });

const registerCompany = async (overrides = {}) => {
  const res = await request(app).post("/api/auth/register-company-admin").send({
    companyName: "Approve Co",
    adminName: "Admin",
    email: "admin@approve.com",
    password: "Password123!",
    ...overrides
  });
  expect(res.status).toBe(201);
  return res;
};

// Creates an HR user in the tenant and returns a login token for them.
const makeHrUser = async (adminToken, companyId) => {
  const bcrypt = require("bcryptjs");
  await User.create({
    companyId,
    name: "HR Person",
    email: "hr@approve.com",
    password: await bcrypt.hash("Password123!", 10),
    role: "HR"
  });
  const login = await request(app).post("/api/auth/login").send({ email: "hr@approve.com", password: "Password123!" });
  return login.body.token;
};

const seedEmployee = async (companyId) => {
  const user = await User.create({
    companyId,
    name: "Emp",
    email: "emp@approve.com",
    password: "x".repeat(60),
    role: "Employee"
  });
  return Employee.create({ companyId, userId: user._id, employeeCode: "AP-1", joinDate: new Date("2026-01-05") });
};

describe("Approval-chain engine", () => {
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

  it("routes a leave through a two-step HR→Admin chain and finalizes on approval", async () => {
    const reg = await registerCompany();
    const adminToken = reg.body.token;
    const companyId = reg.body.user.companyId;
    const hrToken = await makeHrUser(adminToken, companyId);
    const emp = await seedEmployee(companyId);

    // Configure a 2-step chain for leave: HR then Admin.
    const chain = await request(app)
      .put("/api/approvals/chains/leave")
      .set(authHeader(adminToken))
      .send({ steps: [{ order: 1, approverRole: "HR" }, { order: 2, approverRole: "Admin" }] });
    expect(chain.status).toBe(200);

    // Apply leave → an approval request is created; leave stays Pending.
    const apply = await request(app)
      .post("/api/leaves")
      .set(authHeader(adminToken))
      .send({ employeeId: emp._id, fromDate: "2026-08-03", toDate: "2026-08-05", reason: "Trip" });
    expect(apply.status).toBe(201);
    expect(apply.body.approvalRequestId).toBeTruthy();
    const requestId = apply.body.approvalRequestId;

    let leave = await Leave.findById(apply.body._id).lean();
    expect(leave.status).toBe("Pending");

    // Admin cannot act on step 1 (it requires HR).
    const wrongRole = await request(app)
      .post(`/api/approvals/${requestId}/act`)
      .set(authHeader(adminToken))
      .send({ decision: "Approved" });
    expect(wrongRole.status).toBe(403);

    // HR approves step 1 → advances, still Pending.
    const step1 = await request(app)
      .post(`/api/approvals/${requestId}/act`)
      .set(authHeader(hrToken))
      .send({ decision: "Approved", comment: "ok from HR" });
    expect(step1.status).toBe(200);
    expect(step1.body.finalized).toBe(false);

    // HR appears in nobody's pending now; Admin has it as step 2.
    const adminPending = await request(app).get("/api/approvals/pending").set(authHeader(adminToken));
    expect(adminPending.body.data.some((r) => String(r._id) === String(requestId))).toBe(true);

    // Admin approves step 2 → finalized; leave becomes Approved + balance deducted.
    const step2 = await request(app)
      .post(`/api/approvals/${requestId}/act`)
      .set(authHeader(adminToken))
      .send({ decision: "Approved" });
    expect(step2.status).toBe(200);
    expect(step2.body.finalized).toBe(true);

    leave = await Leave.findById(apply.body._id).lean();
    expect(leave.status).toBe("Approved");
    const balance = await LeaveBalance.findOne({ companyId, employeeId: emp._id, leaveType: "Annual", year: 2026 }).lean();
    expect(balance.used).toBe(3);
  });

  it("a rejection at any step ends the request and leaves the balance untouched", async () => {
    const reg = await registerCompany();
    const companyId = reg.body.user.companyId;
    const hrToken = await makeHrUser(reg.body.token, companyId);
    const emp = await seedEmployee(companyId);
    await request(app)
      .put("/api/approvals/chains/leave")
      .set(authHeader(reg.body.token))
      .send({ steps: [{ order: 1, approverRole: "HR" }, { order: 2, approverRole: "Admin" }] });

    const apply = await request(app)
      .post("/api/leaves")
      .set(authHeader(reg.body.token))
      .send({ employeeId: emp._id, fromDate: "2026-08-03", toDate: "2026-08-05", reason: "Trip" });
    const requestId = apply.body.approvalRequestId;

    const reject = await request(app)
      .post(`/api/approvals/${requestId}/act`)
      .set(authHeader(hrToken))
      .send({ decision: "Rejected", comment: "not enough coverage" });
    expect(reject.status).toBe(200);
    expect(reject.body.finalized).toBe(true);
    expect(reject.body.request.status).toBe("Rejected");

    const leave = await Leave.findById(apply.body._id).lean();
    expect(leave.status).toBe("Rejected");
    const balance = await LeaveBalance.findOne({ companyId, employeeId: emp._id, leaveType: "Annual", year: 2026 }).lean();
    expect(balance).toBeNull(); // never deducted
  });

  it("without a configured chain, leave has no approval request (backward compatible)", async () => {
    const reg = await registerCompany();
    const emp = await seedEmployee(reg.body.user.companyId);
    const apply = await request(app)
      .post("/api/leaves")
      .set(authHeader(reg.body.token))
      .send({ employeeId: emp._id, fromDate: "2026-08-03", toDate: "2026-08-05", reason: "Trip" });
    expect(apply.status).toBe(201);
    expect(apply.body.approvalRequestId).toBeNull();
  });
});
