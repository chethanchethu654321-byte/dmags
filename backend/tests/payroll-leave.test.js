const request = require("supertest");
const app = require("../src/app");
const User = require("../src/models/User");
const Employee = require("../src/models/Employee");
const PayrollComponent = require("../src/models/PayrollComponent");
const Bonus = require("../src/models/Bonus");
const LeaveBalance = require("../src/models/LeaveBalance");
const { connectTestDb, clearTestDb, closeTestDb } = require("./helpers/testDb");

const authHeader = (token) => ({ Authorization: `Bearer ${token}` });

const registerCompany = async (overrides = {}) => {
  const res = await request(app).post("/api/auth/register-company-admin").send({
    companyName: "Pay Co",
    adminName: "Admin",
    email: "admin@pay.com",
    password: "Password123!",
    ...overrides
  });
  expect(res.status).toBe(201);
  return res;
};

/** Creates a login-less employee record tied to a fresh User in the tenant. */
const createEmployee = async ({ companyId, employeeCode = "EMP-1" }) => {
  const user = await User.create({
    companyId,
    name: `Worker ${employeeCode}`,
    email: `${employeeCode.toLowerCase()}@pay.com`,
    password: "x".repeat(60),
    role: "Employee"
  });
  const employee = await Employee.create({
    companyId,
    userId: user._id,
    employeeCode,
    joinDate: new Date("2026-01-05"),
    salary: 50000
  });
  return { user, employee };
};

describe("Payroll math and leave balance suite", () => {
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

  // Basic payroll was merged into statutory payroll; bonuses and variable
  // components now flow into the statutory payslip run, and net pay reflects them.
  it("statutory run applies bonus and variable components as month adjustments", async () => {
    const reg = await registerCompany();
    const token = reg.body.token;
    const companyId = reg.body.user.companyId;
    const { employee } = await createEmployee({ companyId });

    const month = "2026-06";
    await PayrollComponent.create([
      { companyId, employeeId: employee._id, month, name: "Travel", componentType: "Earning", amount: 3000 },
      { companyId, employeeId: employee._id, month, name: "Late fine", componentType: "Deduction", amount: 500 }
    ]);
    await Bonus.create({ companyId, employeeId: employee._id, month, amount: 1500, reason: "Referral", grantedBy: reg.body.user.id });

    // Baseline run (no adjustments), then a run with the bonus/components applied.
    const base = await request(app)
      .post("/api/payroll/statutory/run")
      .set(authHeader(token))
      .send({ employeeId: employee._id, month: "2026-05", monthlyCtc: 50000 });
    expect(base.status).toBe(200);
    const baseNet = base.body.payslip.netPay;

    const run = await request(app)
      .post("/api/payroll/statutory/run")
      .set(authHeader(token))
      .send({ employeeId: employee._id, month, monthlyCtc: 50000 });
    expect(run.status).toBe(200);
    const ps = run.body.payslip;

    // The adjustments are recorded on the payslip and net = statutory net + bonus
    // + earning components − deduction components (1500 + 3000 − 500 = +4000).
    expect(ps.earnings.bonus).toBe(1500);
    expect(ps.earnings.variableEarnings).toBe(3000);
    expect(ps.deductions.variableDeductions).toBe(500);
    expect(ps.netPay).toBeCloseTo(baseNet + 4000, 2);
  });

  it("statutory run falls back to the employee's salary when no CTC is given", async () => {
    const reg = await registerCompany();
    const token = reg.body.token;
    const { employee } = await createEmployee({ companyId: reg.body.user.companyId }); // salary 50000
    const run = await request(app)
      .post("/api/payroll/statutory/run")
      .set(authHeader(token))
      .send({ employeeId: employee._id, month: "2026-06" });
    expect(run.status).toBe(200);
    // gross derives from ~50000/12 monthly; ctcMonthly must be positive.
    expect(run.body.payslip.ctcMonthly).toBeGreaterThan(0);
  });

  it("rejects an invalid month on the statutory run", async () => {
    const reg = await registerCompany();
    const token = reg.body.token;
    const { employee } = await createEmployee({ companyId: reg.body.user.companyId });
    const badMonth = await request(app)
      .post("/api/payroll/statutory/run")
      .set(authHeader(token))
      .send({ employeeId: employee._id, month: "06-2026", monthlyCtc: 50000 });
    expect(badMonth.status).toBe(400);
  });

  it("blocks a statutory run against another tenant's employee", async () => {
    const regA = await registerCompany();
    const regB = await registerCompany({ companyName: "Other Pay Co", email: "admin@otherpay.com" });
    const { employee } = await createEmployee({ companyId: regA.body.user.companyId });
    const crossTenant = await request(app)
      .post("/api/payroll/statutory/run")
      .set(authHeader(regB.body.token))
      .send({ employeeId: employee._id, month: "2026-06", monthlyCtc: 50000 });
    expect(crossTenant.status).toBe(404);
  });

  it("approving leave deducts the balance; rejecting an approved leave restores it", async () => {
    const reg = await registerCompany();
    const token = reg.body.token;
    const companyId = reg.body.user.companyId;
    const { employee } = await createEmployee({ companyId });

    const apply = await request(app)
      .post("/api/leaves")
      .set(authHeader(token))
      .send({
        employeeId: employee._id,
        fromDate: "2026-08-03",
        toDate: "2026-08-05",
        leaveType: "Annual",
        reason: "Family event"
      });
    expect(apply.status).toBe(201);
    expect(apply.body.days).toBe(3);

    const approve = await request(app)
      .put(`/api/leaves/${apply.body._id}/status`)
      .set(authHeader(token))
      .send({ status: "Approved" });
    expect(approve.status).toBe(200);

    let balance = await LeaveBalance.findOne({ companyId, employeeId: employee._id, leaveType: "Annual", year: 2026 });
    expect(balance.used).toBe(3);

    const reject = await request(app)
      .put(`/api/leaves/${apply.body._id}/status`)
      .set(authHeader(token))
      .send({ status: "Rejected" });
    expect(reject.status).toBe(200);

    balance = await LeaveBalance.findOne({ companyId, employeeId: employee._id, leaveType: "Annual", year: 2026 });
    expect(balance.used).toBe(0);
  });

  it("refuses approval when the request exceeds the available balance", async () => {
    const reg = await registerCompany();
    const token = reg.body.token;
    const { employee } = await createEmployee({ companyId: reg.body.user.companyId });

    const apply = await request(app)
      .post("/api/leaves")
      .set(authHeader(token))
      .send({
        employeeId: employee._id,
        fromDate: "2026-08-01",
        toDate: "2026-08-20",
        leaveType: "Annual",
        reason: "Long trip"
      });
    expect(apply.status).toBe(201);
    // Working days only (weekends excluded) — TOS-007.
    expect(apply.body.days).toBe(14);

    const approve = await request(app)
      .put(`/api/leaves/${apply.body._id}/status`)
      .set(authHeader(token))
      .send({ status: "Approved" });
    expect(approve.status).toBe(409);
  });
});
