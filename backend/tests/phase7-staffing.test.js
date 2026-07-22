const request = require("supertest");
const app = require("../src/app");
const User = require("../src/models/User");
const Employee = require("../src/models/Employee");
const { connectTestDb, clearTestDb, closeTestDb } = require("./helpers/testDb");

const authHeader = (token) => ({ Authorization: `Bearer ${token}` });

const registerCompany = async (overrides = {}) => {
  const res = await request(app).post("/api/auth/register-company-admin").send({
    companyName: "Staff Co",
    adminName: "Admin",
    email: "admin@staffco.com",
    password: "Password123!",
    ...overrides
  });
  expect(res.status).toBe(201);
  return res;
};

const seedConsultant = async (companyId, code = "C2H-1", type = "C2H") => {
  const user = await User.create({
    companyId,
    name: `Consultant ${code}`,
    email: `${code.toLowerCase()}@staffco.com`,
    password: "x".repeat(60),
    role: "Employee"
  });
  return Employee.create({
    companyId,
    userId: user._id,
    employeeCode: code,
    joinDate: new Date("2026-01-05"),
    employmentType: type
  });
};

describe("Phase 7: staffing / C2H", () => {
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

  const makeClient = async (token, name = "Acme Corp") => {
    const res = await request(app).post("/api/staffing/clients").set(authHeader(token)).send({ name });
    expect(res.status).toBe(201);
    return res.body;
  };

  it("runs the full staffing loop: client → placement (margin) → timesheet → client invoice", async () => {
    const reg = await registerCompany();
    const token = reg.body.token;
    const client = await makeClient(token);
    const consultant = await seedConsultant(reg.body.user.companyId);

    // Placement with bill/pay rates → margin computed.
    const placement = await request(app)
      .post("/api/staffing/placements")
      .set(authHeader(token))
      .send({
        employeeId: consultant._id,
        clientId: client._id,
        role: "Backend Engineer",
        billRate: 100,
        payRate: 70,
        startDate: "2026-04-01"
      });
    expect(placement.status).toBe(201);
    expect(placement.body.margin).toBe(30);
    expect(placement.body.marginPercent).toBe(30);

    // Timesheet → approve → generate client invoice.
    const ts = await request(app)
      .post("/api/staffing/timesheets")
      .set(authHeader(token))
      .send({ placementId: placement.body._id, periodStart: "2026-04-01", periodEnd: "2026-04-15", hours: 80 });
    expect(ts.status).toBe(201);

    // Cannot invoice before approval.
    const tooEarly = await request(app)
      .post(`/api/staffing/invoices/from-timesheet/${ts.body._id}`)
      .set(authHeader(token));
    expect(tooEarly.status).toBe(409);

    await request(app)
      .put(`/api/staffing/timesheets/${ts.body._id}/status`)
      .set(authHeader(token))
      .send({ status: "Approved" });

    const invoice = await request(app)
      .post(`/api/staffing/invoices/from-timesheet/${ts.body._id}`)
      .set(authHeader(token));
    expect(invoice.status).toBe(201);
    expect(invoice.body.amount).toBe(8000); // 80h * 100
    expect(invoice.body.marginAmount).toBe(2400); // 80h * (100-70)
    expect(invoice.body.number).toMatch(/^CINV-/);

    // Double-invoicing is prevented.
    const dup = await request(app)
      .post(`/api/staffing/invoices/from-timesheet/${ts.body._id}`)
      .set(authHeader(token));
    expect(dup.status).toBe(409);
  });

  it("computes bench (unplaced consultants) and margin summary", async () => {
    const reg = await registerCompany();
    const token = reg.body.token;
    const client = await makeClient(token);
    const c1 = await seedConsultant(reg.body.user.companyId, "C2H-A");
    await seedConsultant(reg.body.user.companyId, "C2H-B"); // stays on bench

    // Before any placement: both on the bench.
    let bench = await request(app).get("/api/staffing/bench").set(authHeader(token));
    expect(bench.body.count).toBe(2);

    await request(app)
      .post("/api/staffing/placements")
      .set(authHeader(token))
      .send({ employeeId: c1._id, clientId: client._id, billRate: 120, payRate: 80, startDate: "2026-04-01" });

    // One deployed → one on the bench.
    bench = await request(app).get("/api/staffing/bench").set(authHeader(token));
    expect(bench.body.count).toBe(1);

    const margin = await request(app).get("/api/staffing/margin").set(authHeader(token));
    expect(margin.body.activePlacements).toBe(1);
    expect(margin.body.benchCount).toBe(1);
    expect(margin.body.totalMargin).toBe(40);
    expect(margin.body.marginByClient["Acme Corp"]).toBe(40);
  });

  it("tracks submissions and C2H conversion", async () => {
    const reg = await registerCompany();
    const token = reg.body.token;
    const client = await makeClient(token);
    const consultant = await seedConsultant(reg.body.user.companyId);

    const sub = await request(app)
      .post("/api/staffing/submissions")
      .set(authHeader(token))
      .send({ clientId: client._id, employeeId: consultant._id, role: "SRE", submittedBillRate: 110 });
    expect(sub.status).toBe(201);
    expect(sub.body.status).toBe("Submitted");

    const selected = await request(app)
      .put(`/api/staffing/submissions/${sub.body._id}/status`)
      .set(authHeader(token))
      .send({ status: "Selected" });
    expect(selected.status).toBe(200);

    // Place, then mark C2H converted.
    const placement = await request(app)
      .post("/api/staffing/placements")
      .set(authHeader(token))
      .send({ employeeId: consultant._id, clientId: client._id, billRate: 100, payRate: 75, startDate: "2026-04-01" });
    const converted = await request(app)
      .patch(`/api/staffing/placements/${placement.body._id}/status`)
      .set(authHeader(token))
      .send({ status: "Converted" });
    expect(converted.status).toBe(200);
    expect(converted.body.status).toBe("Converted");
    expect(converted.body.c2hConvertedDate).toBeTruthy();
  });

  it("enforces tenant isolation on placements and clients", async () => {
    const regA = await registerCompany();
    const regB = await registerCompany({ companyName: "Other Staff", email: "admin@otherstaff.com" });
    const clientA = await makeClient(regA.body.token);
    const consultantA = await seedConsultant(regA.body.user.companyId);

    // Tenant B cannot place tenant A's consultant/client.
    const cross = await request(app)
      .post("/api/staffing/placements")
      .set(authHeader(regB.body.token))
      .send({ employeeId: consultantA._id, clientId: clientA._id, billRate: 100, payRate: 70, startDate: "2026-04-01" });
    expect(cross.status).toBe(404);

    // Tenant B sees none of A's clients.
    const list = await request(app).get("/api/staffing/clients").set(authHeader(regB.body.token));
    expect(list.body.total).toBe(0);
  });

  it("validates placement input (rejects missing rates)", async () => {
    const reg = await registerCompany();
    const client = await makeClient(reg.body.token);
    const consultant = await seedConsultant(reg.body.user.companyId);
    const res = await request(app)
      .post("/api/staffing/placements")
      .set(authHeader(reg.body.token))
      .send({ employeeId: consultant._id, clientId: client._id, startDate: "2026-04-01" });
    expect(res.status).toBe(400);
  });
});
