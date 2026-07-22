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

  it("computes net pay from base, manual bonus, bonus records and variable components", async () => {
    const reg = await registerCompany();
    const token = reg.body.token;
    const companyId = reg.body.user.companyId;
    const { employee } = await createEmployee({ companyId });

    const month = "2026-06";
    await PayrollComponent.create([
      { companyId, employeeId: employee._id, month, name: "Travel", componentType: "Earning", amount: 3000 },
      { companyId, employeeId: employee._id, month, name: "Late fine", componentType: "Deduction", amount: 500 }
    ]);
    await Bonus.create({
      companyId,
      employeeId: employee._id,
      month,
      amount: 1500,
      reason: "Referral",
      grantedBy: reg.body.user.id
    });

    const run = await request(app)
      .post("/api/payroll")
      .set(authHeader(token))
      .send({ employeeId: employee._id, month, baseSalary: 50000, deductions: 2000, bonus: 1000 });
    expect(run.status).toBe(200);

    // earnings = 50000 + 1000 + 1500 + 3000 = 55500; deductions = 2000 + 500 = 2500
    expect(run.body.netPay).toBe(53000);
    expect(run.body.breakdown.totalEarnings).toBe(55500);
    expect(run.body.breakdown.totalDeductions).toBe(2500);
    expect(run.body.breakdown.bonusFromRecords).toBe(1500);
    expect(run.body.breakdown.componentEarnings).toBe(3000);
    expect(run.body.breakdown.componentDeductions).toBe(500);
  });

  it("rejects invalid payroll input: bad month, negative amounts, deductions above earnings", async () => {
    const reg = await registerCompany();
    const token = reg.body.token;
    const { employee } = await createEmployee({ companyId: reg.body.user.companyId });

    const badMonth = await request(app)
      .post("/api/payroll")
      .set(authHeader(token))
      .send({ employeeId: employee._id, month: "06-2026", baseSalary: 50000 });
    expect(badMonth.status).toBe(400);

    const negative = await request(app)
      .post("/api/payroll")
      .set(authHeader(token))
      .send({ employeeId: employee._id, month: "2026-06", baseSalary: -1 });
    expect(negative.status).toBe(400);

    const overDeducted = await request(app)
      .post("/api/payroll")
      .set(authHeader(token))
      .send({ employeeId: employee._id, month: "2026-06", baseSalary: 1000, deductions: 5000 });
    expect(overDeducted.status).toBe(400);
  });

  it("blocks payroll runs against another tenant's employee", async () => {
    const regA = await registerCompany();
    const regB = await registerCompany({ companyName: "Other Pay Co", email: "admin@otherpay.com" });
    const { employee } = await createEmployee({ companyId: regA.body.user.companyId });

    const crossTenant = await request(app)
      .post("/api/payroll")
      .set(authHeader(regB.body.token))
      .send({ employeeId: employee._id, month: "2026-06", baseSalary: 50000 });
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
