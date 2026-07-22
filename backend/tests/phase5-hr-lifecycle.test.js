const request = require("supertest");
const app = require("../src/app");
const User = require("../src/models/User");
const Employee = require("../src/models/Employee");
const Holiday = require("../src/models/Holiday");
const { connectTestDb, clearTestDb, closeTestDb } = require("./helpers/testDb");

const authHeader = (token) => ({ Authorization: `Bearer ${token}` });

const registerCompany = async (overrides = {}) => {
  const res = await request(app).post("/api/auth/register-company-admin").send({
    companyName: "HR Co",
    adminName: "Admin",
    email: "admin@hrco.com",
    password: "Password123!",
    ...overrides
  });
  expect(res.status).toBe(201);
  return res;
};

// Creates an employee + its User login directly (login-capable).
const seedEmployee = async (companyId, code, email, password = null) => {
  const bcrypt = require("bcryptjs");
  const user = await User.create({
    companyId,
    name: `Emp ${code}`,
    email,
    password: password ? await bcrypt.hash(password, 10) : "x".repeat(60),
    role: "Employee"
  });
  const employee = await Employee.create({
    companyId,
    userId: user._id,
    employeeCode: code,
    joinDate: new Date("2026-01-05"),
    salary: 40000
  });
  return { user, employee };
};

describe("Phase 5: HR lifecycle", () => {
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

  describe("offboarding (TOS-005)", () => {
    it("disables login, revokes sessions, marks Exited, reclaims the seat", async () => {
      const reg = await registerCompany();
      const companyId = reg.body.user.companyId;
      const { employee } = await seedEmployee(companyId, "EMP-OFF", "off@hrco.com", "Password123!x");

      // Employee can log in beforehand.
      const before = await request(app).post("/api/auth/login").send({ email: "off@hrco.com", password: "Password123!x" });
      expect(before.status).toBe(200);

      const off = await request(app)
        .post(`/api/employees/${employee._id}/offboard`)
        .set(authHeader(reg.body.token))
        .send({ exitType: "Resignation", exitReason: "Moving on" });
      expect(off.status).toBe(200);

      // Login now blocked.
      const after = await request(app).post("/api/auth/login").send({ email: "off@hrco.com", password: "Password123!x" });
      expect(after.status).toBe(403);

      // Excluded from the active directory.
      const list = await request(app).get("/api/employees?limit=100").set(authHeader(reg.body.token));
      expect(list.body.data.some((e) => String(e._id) === String(employee._id))).toBe(false);

      // Visible again with includeExited.
      const withExited = await request(app)
        .get("/api/employees?limit=100&includeExited=true")
        .set(authHeader(reg.body.token));
      expect(withExited.body.data.some((e) => String(e._id) === String(employee._id))).toBe(true);

      // Seat reclaimed: usage.users back to 1 (admin only).
      const usage = await request(app).get("/api/billing/usage").set(authHeader(reg.body.token));
      expect(usage.body.usage.users.current).toBe(1);

      // Idempotency guard.
      const again = await request(app)
        .post(`/api/employees/${employee._id}/offboard`)
        .set(authHeader(reg.body.token))
        .send({});
      expect(again.status).toBe(409);
    });
  });

  describe("leave engine v2 (TOS-007)", () => {
    it("counts working days excluding weekends and holidays, and rejects overlap", async () => {
      const reg = await registerCompany();
      const companyId = reg.body.user.companyId;
      const { employee } = await seedEmployee(companyId, "EMP-LV", "lv@hrco.com");

      // Mon 2026-08-03 .. Fri 2026-08-07 = 5 weekdays; mark Wed a holiday → 4.
      await Holiday.create({ companyId, name: "Mid-week", date: new Date("2026-08-05T00:00:00Z") });

      const apply = await request(app)
        .post("/api/leaves")
        .set(authHeader(reg.body.token))
        .send({ employeeId: employee._id, fromDate: "2026-08-03", toDate: "2026-08-07", reason: "Trip" });
      expect(apply.status).toBe(201);
      expect(apply.body.days).toBe(4);

      // Overlapping request is rejected.
      const overlap = await request(app)
        .post("/api/leaves")
        .set(authHeader(reg.body.token))
        .send({ employeeId: employee._id, fromDate: "2026-08-06", toDate: "2026-08-10", reason: "Overlap" });
      expect(overlap.status).toBe(409);

      // A weekend-only range has no working days.
      const weekend = await request(app)
        .post("/api/leaves")
        .set(authHeader(reg.body.token))
        .send({ employeeId: employee._id, fromDate: "2026-08-08", toDate: "2026-08-09", reason: "Weekend" });
      expect(weekend.status).toBe(400);
    });
  });

  describe("document vault (TOS-018)", () => {
    it("uploads, lists, downloads, and tenant-isolates documents", async () => {
      const reg = await registerCompany();
      const pdf = Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.from("hello doc")]);

      const up = await request(app)
        .post("/api/documents")
        .set(authHeader(reg.body.token))
        .field("category", "Contract")
        .attach("file", pdf, { filename: "contract.pdf", contentType: "application/pdf" });
      expect(up.status).toBe(201);
      expect(up.body.id).toBeDefined();

      const list = await request(app).get("/api/documents").set(authHeader(reg.body.token));
      expect(list.body.total).toBe(1);
      expect(list.body.data[0].data).toBeUndefined(); // binary not leaked in listings

      const dl = await request(app).get(`/api/documents/${up.body.id}/download`).set(authHeader(reg.body.token));
      expect(dl.status).toBe(200);
      expect(dl.headers["content-type"]).toContain("application/pdf");

      // A spoofed .pdf (bad magic bytes) is rejected.
      const bad = await request(app)
        .post("/api/documents")
        .set(authHeader(reg.body.token))
        .attach("file", Buffer.from("not a pdf"), { filename: "x.pdf", contentType: "application/pdf" });
      expect(bad.status).toBe(400);

      // Another tenant cannot see or download it.
      const regB = await registerCompany({ companyName: "Other", email: "admin@other5.com" });
      const isolated = await request(app).get("/api/documents").set(authHeader(regB.body.token));
      expect(isolated.body.total).toBe(0);
      const crossDl = await request(app).get(`/api/documents/${up.body.id}/download`).set(authHeader(regB.body.token));
      expect(crossDl.status).toBe(404);
    });
  });

  describe("offer PDF (TOS-018)", () => {
    it("renders an offer letter as a PDF", async () => {
      const reg = await registerCompany();
      const job = await request(app)
        .post("/api/jobs")
        .set(authHeader(reg.body.token))
        .send({ title: "Eng", description: "d", department: "Eng" });
      const cand = await request(app)
        .post("/api/candidates")
        .set(authHeader(reg.body.token))
        .send({ jobId: job.body._id, fullName: "Pat Doe", email: "pat@x.com" });
      const offer = await request(app)
        .post("/api/offers")
        .set(authHeader(reg.body.token))
        .send({ candidateId: cand.body._id, offeredRole: "Engineer", ctc: 120000, joiningDate: "2026-09-01", content: "Welcome!" });

      const pdf = await request(app).get(`/api/offers/${offer.body._id}/pdf`).set(authHeader(reg.body.token));
      expect(pdf.status).toBe(200);
      expect(pdf.headers["content-type"]).toContain("application/pdf");
      expect(pdf.body.slice(0, 5).toString()).toBe("%PDF-");
    });
  });

  describe("onboarding checklist", () => {
    it("creates and completes onboarding tasks for an employee", async () => {
      const reg = await registerCompany();
      const { employee } = await seedEmployee(reg.body.user.companyId, "EMP-OB", "ob@hrco.com");

      const create = await request(app)
        .post("/api/onboarding/tasks")
        .set(authHeader(reg.body.token))
        .send({ employeeId: employee._id, title: "Sign NDA", dueDate: "2026-02-01" });
      expect(create.status).toBe(201);
      expect(create.body.status).toBe("Pending");

      const done = await request(app)
        .put(`/api/onboarding/tasks/${create.body._id}/status`)
        .set(authHeader(reg.body.token))
        .send({ status: "Done" });
      expect(done.status).toBe(200);
      expect(done.body.completedAt).toBeTruthy();

      const list = await request(app)
        .get(`/api/onboarding/tasks?employeeId=${employee._id}`)
        .set(authHeader(reg.body.token));
      expect(list.body.data).toHaveLength(1);
    });
  });

  describe("attendance v2 bulk (TOS-017)", () => {
    it("marks attendance for many employees in one request", async () => {
      const reg = await registerCompany();
      const companyId = reg.body.user.companyId;
      const a = await seedEmployee(companyId, "EMP-A", "a@hrco.com");
      const b = await seedEmployee(companyId, "EMP-B", "b@hrco.com");

      const res = await request(app)
        .post("/api/attendance/bulk")
        .set(authHeader(reg.body.token))
        .send({
          date: "2026-03-02",
          entries: [
            { employeeId: a.employee._id, status: "Present", checkIn: "09:00" },
            { employeeId: b.employee._id, status: "WFH" },
            { employeeId: "0123456789abcdef01234567", status: "Present" }
          ]
        });
      expect(res.status).toBe(200);
      expect(res.body.marked).toBe(2);
      expect(res.body.skipped).toBe(1);
    });
  });

  describe("org chart", () => {
    it("sets a manager and lists direct reports", async () => {
      const reg = await registerCompany();
      const companyId = reg.body.user.companyId;
      const mgr = await seedEmployee(companyId, "MGR-1", "mgr@hrco.com");
      const rep = await seedEmployee(companyId, "REP-1", "rep@hrco.com");

      const setMgr = await request(app)
        .patch(`/api/employees/${rep.employee._id}/manager`)
        .set(authHeader(reg.body.token))
        .send({ managerId: mgr.employee._id.toString() });
      expect(setMgr.status).toBe(200);

      const reports = await request(app)
        .get(`/api/employees/${mgr.employee._id}/reports`)
        .set(authHeader(reg.body.token));
      expect(reports.body.data).toHaveLength(1);
      expect(String(reports.body.data[0]._id)).toBe(String(rep.employee._id));

      // Self-management is rejected.
      const self = await request(app)
        .patch(`/api/employees/${rep.employee._id}/manager`)
        .set(authHeader(reg.body.token))
        .send({ managerId: rep.employee._id.toString() });
      expect(self.status).toBe(400);
    });
  });
});
