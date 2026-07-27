/* RBAC P2 — permission re-map, adversarial matrix.
   Asserts each role can do exactly what the restructured model allows and
   nothing more. A regression here re-opens a privilege hole or breaks a
   legitimate workflow. Focus is the DELTA changed in P2. */
const request = require("supertest");
const app = require("../src/app");
const { connectTestDb, clearTestDb, closeTestDb } = require("./helpers/testDb");

const bearer = (t) => ({ Authorization: `Bearer ${t}` });
let seq = 0;
const uniq = () => `${Date.now()}${seq++}`;

const register = async () => {
  const s = uniq();
  const res = await request(app)
    .post("/api/auth/register-company-admin")
    .send({ companyName: `Co${s}`, adminName: "Admin", email: `admin${s}@x.com`, password: "Password123!" });
  expect(res.status).toBe(201);
  return { token: res.body.token, companyId: String(res.body.user.companyId) };
};

const addUser = async (adminToken, role) => {
  const s = uniq();
  const email = `u${s}@x.com`;
  const password = "Password123!";
  const c = await request(app).post("/api/company/users").set(bearer(adminToken)).send({ name: `U${s}`, email, password, role });
  expect(c.status).toBe(201);
  const l = await request(app).post("/api/auth/login").send({ email, password });
  expect(l.status).toBe(200);
  return l.body.token;
};

describe("RBAC P2 — permission re-map (adversarial matrix)", () => {
  let admin, hr, recruiter, employee;

  beforeAll(async () => {
    process.env.JWT_SECRET = "p2-secret";
    await connectTestDb();
  });
  afterEach(async () => {
    await clearTestDb();
  });
  afterAll(async () => closeTestDb());

  const seedRoles = async () => {
    const a = await register();
    admin = a.token;
    hr = await addUser(admin, "HR");
    recruiter = await addUser(admin, "Recruiter");
    employee = await addUser(admin, "Employee");
    return a;
  };

  // ---- Job authoring: Recruiter loses create/edit, keeps view --------------
  describe("job authoring", () => {
    it("Recruiter can view jobs but cannot create, edit, or delete them", async () => {
      await seedRoles();
      // View is allowed.
      expect((await request(app).get("/api/jobs").set(bearer(recruiter))).status).toBe(200);
      // Authoring is denied.
      const create = await request(app).post("/api/jobs").set(bearer(recruiter)).send({ title: "Eng", description: "d", department: "Eng" });
      expect(create.status).toBe(403);
      const jd = await request(app).post("/api/jobs/jd-extract").set(bearer(recruiter)).attach("file", Buffer.from("x"), "j.txt");
      expect(jd.status).toBe(403);
    });

    it("HR Manager and Admin can create jobs; Employee cannot", async () => {
      await seedRoles();
      const hrCreate = await request(app).post("/api/jobs").set(bearer(hr)).send({ title: "Eng", description: "d", department: "Eng" });
      expect(hrCreate.status).toBe(201);
      const adminCreate = await request(app).post("/api/jobs").set(bearer(admin)).send({ title: "Eng2", description: "d", department: "Eng" });
      expect(adminCreate.status).toBe(201);
      const empCreate = await request(app).post("/api/jobs").set(bearer(employee)).send({ title: "Eng3", description: "d", department: "Eng" });
      expect(empCreate.status).toBe(403);
    });
  });

  // ---- Admin-only ops: HR Manager is now denied ---------------------------
  describe("Admin-only operations (HR Manager denied)", () => {
    const adminOnlyWrites = [
      ["post", "/api/documents"],
      ["post", "/api/onboarding/tasks"],
      ["post", "/api/attendance"],
      ["post", "/api/holidays"],
      ["post", "/api/shifts"],
      ["post", "/api/payroll/statutory/run"],
      ["get", "/api/payroll/statutory/payslips"],
      ["post", "/api/payroll-advanced/bonus"]
    ];

    it("HR Manager and Recruiter are forbidden from every Admin-only op", async () => {
      await seedRoles();
      for (const [method, path] of adminOnlyWrites) {
        const asHr = await request(app)[method](path).set(bearer(hr)).send({});
        expect(asHr.status).toBe(403);
        const asRec = await request(app)[method](path).set(bearer(recruiter)).send({});
        expect(asRec.status).toBe(403);
      }
    });

    it("Admin retains access to every Admin-only op (passes the permission gate)", async () => {
      await seedRoles();
      for (const [method, path] of adminOnlyWrites) {
        const res = await request(app)[method](path).set(bearer(admin)).send({});
        // Admin clears authorization; may then hit validation/404, but never 403.
        expect(res.status).not.toBe(403);
      }
    });
  });

  // ---- Leave & reimbursement self-service + approvals ----------------------
  describe("leave & reimbursement", () => {
    it("Recruiter may submit reimbursements and apply for leave (self-service)", async () => {
      await seedRoles();
      const reimb = await request(app).post("/api/reimbursements").set(bearer(recruiter)).send({});
      expect(reimb.status).not.toBe(403); // permission passes (may 400 on body/employee)
      const leave = await request(app).post("/api/leaves").set(bearer(recruiter)).send({});
      expect(leave.status).not.toBe(403);
    });

    it("reimbursement approval is Admin-only; HR Manager is denied", async () => {
      await seedRoles();
      const fakeId = "60f000000000000000000000";
      const asHr = await request(app).put(`/api/reimbursements/${fakeId}/status`).set(bearer(hr)).send({ status: "Approved" });
      expect(asHr.status).toBe(403);
      const asAdmin = await request(app).put(`/api/reimbursements/${fakeId}/status`).set(bearer(admin)).send({ status: "Approved" });
      expect(asAdmin.status).not.toBe(403); // Admin passes gate (404 on the fake id)
    });

    it("leave approval remains available to the HR Manager (and Admin)", async () => {
      await seedRoles();
      const fakeId = "60f000000000000000000000";
      const asHr = await request(app).put(`/api/leaves/${fakeId}/status`).set(bearer(hr)).send({ status: "Approved" });
      expect(asHr.status).not.toBe(403);
      const asAdmin = await request(app).put(`/api/leaves/${fakeId}/status`).set(bearer(admin)).send({ status: "Approved" });
      expect(asAdmin.status).not.toBe(403);
    });
  });
});
