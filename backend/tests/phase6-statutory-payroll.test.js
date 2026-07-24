const request = require("supertest");
const app = require("../src/app");
const User = require("../src/models/User");
const Employee = require("../src/models/Employee");
const { connectTestDb, clearTestDb, closeTestDb } = require("./helpers/testDb");

const authHeader = (token) => ({ Authorization: `Bearer ${token}` });

const registerCompany = async (overrides = {}) => {
  const res = await request(app).post("/api/auth/register-company-admin").send({
    companyName: "Pay Co",
    adminName: "Admin",
    email: "admin@payco.com",
    password: "Password123!",
    ...overrides
  });
  expect(res.status).toBe(201);
  return res;
};

const seedEmployee = async (companyId, code = "EMP-P1", salary = 0) => {
  const user = await User.create({
    companyId,
    name: `Emp ${code}`,
    email: `${code.toLowerCase()}@payco.com`,
    password: "x".repeat(60),
    role: "Employee"
  });
  return Employee.create({ companyId, userId: user._id, employeeCode: code, joinDate: new Date("2026-01-05"), salary });
};

describe("Phase 6: statutory payroll", () => {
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

  it("exposes the effective policy with India defaults and a disclaimer", async () => {
    const reg = await registerCompany();
    const res = await request(app).get("/api/payroll/statutory/policy").set(authHeader(reg.body.token));
    expect(res.status).toBe(200);
    expect(res.body.policy.pf.employeePercent).toBe(12);
    expect(res.body.policy.esi.grossCeiling).toBe(21000);
    expect(res.body.disclaimer).toMatch(/not tax advice/i);
  });

  it("runs a statutory payroll and stores a payslip with the full breakdown", async () => {
    const reg = await registerCompany();
    const emp = await seedEmployee(reg.body.user.companyId);

    const run = await request(app)
      .post("/api/payroll/statutory/run")
      .set(authHeader(reg.body.token))
      .send({ employeeId: emp._id, month: "2026-04", structure: { basic: 10000, hra: 4000, specialAllowance: 6000 } });
    expect(run.status).toBe(200);
    expect(run.body.payslip.earnings.gross).toBe(20000);
    expect(run.body.payslip.deductions.pfEmployee).toBe(1200);
    expect(run.body.payslip.deductions.esiEmployee).toBe(150);
    expect(run.body.payslip.netPay).toBe(18650);
    expect(run.body.payslip.status).toBe("Draft");
  });

  it("runs statutory payroll for ALL active employees in one call, skipping those without salary", async () => {
    const reg = await registerCompany();
    const cid = reg.body.user.companyId;
    await seedEmployee(cid, "EMP-A1", 600000); // salary fallback -> runs
    await seedEmployee(cid, "EMP-A2", 900000); // salary fallback -> runs
    await seedEmployee(cid, "EMP-A3", 0); // no salary -> skipped, not fatal

    const res = await request(app)
      .post("/api/payroll/statutory/run-all")
      .set(authHeader(reg.body.token))
      .send({ month: "2026-05" });
    expect(res.status).toBe(200);
    expect(res.body.ran).toBe(2);
    expect(res.body.skipped).toBe(1);
    expect(res.body.totalNetPay).toBeGreaterThan(0);
    expect(res.body.errors).toHaveLength(1);

    // Two Draft payslips now exist for the month — no per-employee clicking.
    const slips = await request(app)
      .get("/api/payroll/statutory/payslips?month=2026-05")
      .set(authHeader(reg.body.token));
    expect(slips.body.total).toBe(2);
  });

  it("derives structure from monthlyCtc when no explicit structure is given", async () => {
    const reg = await registerCompany();
    const emp = await seedEmployee(reg.body.user.companyId);
    const run = await request(app)
      .post("/api/payroll/statutory/run")
      .set(authHeader(reg.body.token))
      .send({ employeeId: emp._id, month: "2026-04", monthlyCtc: 100000 });
    expect(run.status).toBe(200);
    expect(run.body.payslip.earnings.basic).toBe(50000);
    expect(run.body.payslip.earnings.hra).toBe(20000);
  });

  it("locks a finalized pay cycle against re-runs", async () => {
    const reg = await registerCompany();
    const emp = await seedEmployee(reg.body.user.companyId);
    const run = await request(app)
      .post("/api/payroll/statutory/run")
      .set(authHeader(reg.body.token))
      .send({ employeeId: emp._id, month: "2026-04", monthlyCtc: 50000 });
    const finalize = await request(app)
      .post(`/api/payroll/statutory/payslips/${run.body.payslip._id}/finalize`)
      .set(authHeader(reg.body.token));
    expect(finalize.status).toBe(200);
    expect(finalize.body.locked).toBe(true);

    const rerun = await request(app)
      .post("/api/payroll/statutory/run")
      .set(authHeader(reg.body.token))
      .send({ employeeId: emp._id, month: "2026-04", monthlyCtc: 60000 });
    expect(rerun.status).toBe(409);
  });

  it("honors a policy override (disable ESI) on the next run", async () => {
    const reg = await registerCompany();
    const emp = await seedEmployee(reg.body.user.companyId);

    const upd = await request(app)
      .put("/api/payroll/statutory/policy")
      .set(authHeader(reg.body.token))
      .send({ esi: { enabled: false } });
    expect(upd.status).toBe(200);

    const run = await request(app)
      .post("/api/payroll/statutory/run")
      .set(authHeader(reg.body.token))
      .send({ employeeId: emp._id, month: "2026-05", structure: { basic: 10000, hra: 4000, specialAllowance: 6000 } });
    expect(run.body.payslip.deductions.esiEmployee).toBe(0);
    expect(run.body.payslip.esiApplicable).toBe(false);
  });

  it("renders a payslip PDF", async () => {
    const reg = await registerCompany();
    const emp = await seedEmployee(reg.body.user.companyId);
    const run = await request(app)
      .post("/api/payroll/statutory/run")
      .set(authHeader(reg.body.token))
      .send({ employeeId: emp._id, month: "2026-04", monthlyCtc: 50000 });
    const pdf = await request(app)
      .get(`/api/payroll/statutory/payslips/${run.body.payslip._id}/pdf`)
      .set(authHeader(reg.body.token));
    expect(pdf.status).toBe(200);
    expect(pdf.headers["content-type"]).toContain("application/pdf");
    expect(pdf.body.slice(0, 5).toString()).toBe("%PDF-");
  });

  it("exports statutory registers as CSV for a month", async () => {
    const reg = await registerCompany();
    const emp = await seedEmployee(reg.body.user.companyId, "EMP-REG");
    await request(app)
      .post("/api/payroll/statutory/run")
      .set(authHeader(reg.body.token))
      .send({ employeeId: emp._id, month: "2026-04", structure: { basic: 10000, hra: 4000, specialAllowance: 6000 } });

    const pf = await request(app)
      .get("/api/payroll/statutory/registers/pf?month=2026-04")
      .set(authHeader(reg.body.token));
    expect(pf.status).toBe(200);
    expect(pf.headers["content-type"]).toContain("text/csv");
    expect(pf.text).toContain("EMP-REG");
    expect(pf.text).toContain("Employer EPS");

    const unknown = await request(app)
      .get("/api/payroll/statutory/registers/nonsense?month=2026-04")
      .set(authHeader(reg.body.token));
    expect(unknown.status).toBe(400);
  });

  it("requires either structure or monthlyCtc (validation)", async () => {
    const reg = await registerCompany();
    const emp = await seedEmployee(reg.body.user.companyId);
    const res = await request(app)
      .post("/api/payroll/statutory/run")
      .set(authHeader(reg.body.token))
      .send({ employeeId: emp._id, month: "2026-04" });
    expect(res.status).toBe(400);
  });
});
