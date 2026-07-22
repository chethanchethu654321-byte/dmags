const request = require("supertest");
const app = require("../src/app");
const User = require("../src/models/User");
const Company = require("../src/models/Company");
const Employee = require("../src/models/Employee");
const { connectTestDb, clearTestDb, closeTestDb } = require("./helpers/testDb");

const authHeader = (token) => ({ Authorization: `Bearer ${token}` });

const registerCompany = async (overrides = {}) => {
  const res = await request(app).post("/api/auth/register-company-admin").send({
    companyName: "Harden Co",
    adminName: "Admin",
    email: "admin@harden.com",
    password: "Password123!",
    ...overrides
  });
  expect(res.status).toBe(201);
  return res;
};

describe("Phase 10: enterprise hardening", () => {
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

  describe("health & readiness probes", () => {
    it("liveness /health is always ok; readiness /ready checks the DB", async () => {
      const health = await request(app).get("/health");
      expect(health.status).toBe(200);
      expect(health.body.status).toBe("ok");

      const ready = await request(app).get("/ready");
      expect(ready.status).toBe(200);
      expect(ready.body.status).toBe("ready");
      expect(ready.body.checks.db).toBe("connected");
    });
  });

  describe("optimistic concurrency", () => {
    it("rejects a stale-version company profile update with 409", async () => {
      const reg = await registerCompany();
      const token = reg.body.token;
      const company = await Company.findById(reg.body.user.companyId).lean();
      const version = company.__v;

      // First update at the correct version succeeds.
      const ok = await request(app)
        .patch("/api/company/profile")
        .set(authHeader(token))
        .send({ name: "Renamed Co", expectedVersion: version });
      expect(ok.status).toBe(200);

      // A second update at the now-stale version is rejected.
      const stale = await request(app)
        .patch("/api/company/profile")
        .set(authHeader(token))
        .send({ name: "Race", expectedVersion: version });
      expect(stale.status).toBe(409);
      expect(stale.body.code).toBe("VERSION_CONFLICT");
    });

    it("still allows updates without a version (backward compatible)", async () => {
      const reg = await registerCompany();
      const res = await request(app)
        .patch("/api/company/profile")
        .set(authHeader(reg.body.token))
        .send({ name: "No Version" });
      expect(res.status).toBe(200);
    });
  });

  describe("data-subject requests (GDPR/DPDP)", () => {
    it("exports and then erases a user's data", async () => {
      const reg = await registerCompany();
      const token = reg.body.token;
      const companyId = reg.body.user.companyId;

      // Create a target user via an employee.
      const emp = await request(app)
        .post("/api/employees")
        .set(authHeader(token))
        .send({ fullName: "Data Subject", email: "subject@harden.com", employeeCode: "DS-1", joinDate: "2026-02-01", password: "SubjectPass123" });
      expect(emp.status).toBe(201);
      const employee = await Employee.findById(emp.body._id).lean();
      const userId = employee.userId;

      const exp = await request(app).get(`/api/company/data-subject/${userId}/export`).set(authHeader(token));
      expect(exp.status).toBe(200);
      expect(exp.body.subject.user.email).toBe("subject@harden.com");
      expect(exp.body.records).toHaveProperty("leaves");

      const erase = await request(app).post(`/api/company/data-subject/${userId}/erase`).set(authHeader(token));
      expect(erase.status).toBe(200);

      const after = await User.findById(userId).lean();
      expect(after.name).toBe("Redacted User");
      expect(after.email).toMatch(/redacted\+.*@deleted\.invalid/);
      expect(after.disabledAt).toBeTruthy();
    });

    it("refuses to let an admin erase their own account", async () => {
      const reg = await registerCompany();
      const res = await request(app)
        .post(`/api/company/data-subject/${reg.body.user.id}/erase`)
        .set(authHeader(reg.body.token));
      expect(res.status).toBe(400);
    });
  });
});
