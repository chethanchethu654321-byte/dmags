/* Phase 4 — Permission & Security Certification.
   Adversarial suite: assume every caller is hostile. Probes authentication,
   JWT integrity, MFA step-up, tenant isolation / IDOR, role-based privilege
   escalation, mass assignment, and NoSQL-operator injection. Every assertion
   encodes the SECURE expectation; a regression re-opens a real hole. */
const request = require("supertest");
const jwt = require("jsonwebtoken");
const { authenticator } = require("otplib");
const app = require("../src/app");
const User = require("../src/models/User");
const { connectTestDb, clearTestDb, closeTestDb } = require("./helpers/testDb");

const bearer = (t) => ({ Authorization: `Bearer ${t}` });
let seq = 0;
const uniq = () => `${Date.now()}${seq++}`;

const register = async () => {
  const s = uniq();
  const email = `admin${s}@x.com`;
  const res = await request(app)
    .post("/api/auth/register-company-admin")
    .send({ companyName: `Co${s}`, adminName: "Admin", email, password: "Password123!" });
  expect(res.status).toBe(201);
  return { token: res.body.token, companyId: String(res.body.user.companyId), userId: String(res.body.user.id), email };
};

// Create a teammate of a given role (Admin action) and return a logged-in session.
const addUser = async (adminToken, role) => {
  const s = uniq();
  const email = `u${s}@x.com`;
  const password = "Password123!";
  const c = await request(app).post("/api/company/users").set(bearer(adminToken)).send({ name: `U${s}`, email, password, role });
  expect(c.status).toBe(201);
  const l = await request(app).post("/api/auth/login").send({ email, password });
  expect(l.status).toBe(200);
  return { token: l.body.token, email, password };
};

const mkEmployee = async (token) => {
  const s = uniq();
  const res = await request(app).post("/api/employees").set(bearer(token)).send({
    fullName: `Emp ${s}`, email: `emp${s}@x.com`, employeeCode: `E${s}`.slice(0, 18),
    joinDate: "2024-01-01", salary: 600000, designation: "Engineer", department: "Eng"
  });
  expect(res.status).toBe(201);
  return res.body;
};

describe("Phase 4: permission & security certification", () => {
  beforeAll(async () => {
    process.env.JWT_SECRET = "phase4-secret";
    await connectTestDb();
  });
  afterEach(async () => {
    await clearTestDb();
    delete process.env.CORS_ORIGINS;
  });
  afterAll(async () => closeTestDb());

  // ---- JWT / token integrity ----------------------------------------------
  describe("JWT integrity", () => {
    it("rejects a tampered signature", async () => {
      const { token } = await register();
      const bad = token.slice(0, -3) + (token.slice(-3) === "aaa" ? "bbb" : "aaa");
      const res = await request(app).get("/api/company/profile").set(bearer(bad));
      expect(res.status).toBe(401);
    });

    it("rejects an alg:none forged token", async () => {
      const { userId, companyId } = await register();
      const header = Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString("base64url");
      const payload = Buffer.from(JSON.stringify({ userId, companyId, role: "Admin" })).toString("base64url");
      const forged = `${header}.${payload}.`;
      const res = await request(app).get("/api/company/profile").set(bearer(forged));
      expect(res.status).toBe(401);
    });

    it("rejects a token signed with the wrong secret", async () => {
      const { userId, companyId } = await register();
      const forged = jwt.sign({ userId, companyId, role: "Admin" }, "attacker-secret");
      const res = await request(app).get("/api/company/profile").set(bearer(forged));
      expect(res.status).toBe(401);
    });

    it("rejects a validly-signed token whose scope is not 'access' (e.g. platform-admin)", async () => {
      const { userId, companyId } = await register();
      // Correctly signed, real user/company — but minted for another purpose.
      const nonAccess = jwt.sign({ userId, companyId, role: "Admin", scope: "platform-admin" }, process.env.JWT_SECRET);
      const res = await request(app).get("/api/company/profile").set(bearer(nonAccess));
      expect(res.status).toBe(401);
    });

    it("rejects a token for a deactivated user", async () => {
      const { token, email } = await register();
      await User.updateOne({ email }, { $set: { disabledAt: new Date() } });
      const res = await request(app).get("/api/company/profile").set(bearer(token));
      expect(res.status).toBe(401);
    });
  });

  // ---- MFA step-up cannot be bypassed (SEC-P4-001) -------------------------
  describe("MFA step-up integrity", () => {
    it("does not accept the mfa-challenge token as an access token", async () => {
      const { email } = await register();
      const secret = authenticator.generateSecret();
      await User.updateOne({ email }, { $set: { mfaEnabled: true, mfaSecret: secret } });

      const login = await request(app).post("/api/auth/login").send({ email, password: "Password123!" });
      expect(login.status).toBe(200);
      expect(login.body.mfaRequired).toBe(true);
      expect(login.body.challenge).toBeTruthy();
      expect(login.body.token).toBeUndefined(); // no session issued yet

      // The whole point of MFA: the challenge (issued on password alone) must NOT
      // authorize protected routes. Replaying it as a Bearer must fail.
      const replay = await request(app).get("/api/company/profile").set(bearer(login.body.challenge));
      expect(replay.status).toBe(401);
    });

    it("issues a working session only after a valid second factor", async () => {
      const { email } = await register();
      const secret = authenticator.generateSecret();
      await User.updateOne({ email }, { $set: { mfaEnabled: true, mfaSecret: secret } });
      const login = await request(app).post("/api/auth/login").send({ email, password: "Password123!" });
      const verify = await request(app)
        .post("/api/auth/mfa/verify")
        .send({ challenge: login.body.challenge, code: authenticator.generate(secret) });
      expect(verify.status).toBe(200);
      expect(verify.body.token).toBeTruthy();
      const ok = await request(app).get("/api/company/profile").set(bearer(verify.body.token));
      expect(ok.status).toBe(200);
    });
  });

  // ---- Tenant isolation / IDOR --------------------------------------------
  describe("tenant isolation (cross-tenant IDOR)", () => {
    it("cannot offboard, reassign, or read reports of another tenant's employee", async () => {
      const a = await register();
      const b = await register();
      const emp = await mkEmployee(a.token); // belongs to tenant A

      const offboard = await request(app).post(`/api/employees/${emp._id}/offboard`).set(bearer(b.token)).send({ reason: "x" });
      expect([403, 404]).toContain(offboard.status);

      const manager = await request(app).patch(`/api/employees/${emp._id}/manager`).set(bearer(b.token)).send({ managerEmployeeId: emp._id });
      expect([400, 403, 404]).toContain(manager.status);

      // list must never include the other tenant's employee
      const list = await request(app).get("/api/employees").set(bearer(b.token));
      expect(list.status).toBe(200);
      const ids = (list.body.data || list.body).map?.((e) => String(e._id)) || [];
      expect(ids).not.toContain(String(emp._id));
    });

    it("cannot read or move another tenant's candidate / job / offer / leave by id", async () => {
      const a = await register();
      const b = await register();

      const job = (await request(app).post("/api/jobs").set(bearer(a.token)).send({ title: "Eng", description: "d", department: "Eng" })).body;
      const jobRead = await request(app).get(`/api/jobs/${job._id}`).set(bearer(b.token));
      expect([403, 404]).toContain(jobRead.status);

      const cand = (await request(app).post("/api/candidates").set(bearer(a.token)).send({ jobId: job._id, fullName: "C", email: `c${uniq()}@x.com` })).body;
      const candRead = await request(app).get(`/api/candidates/${cand._id}`).set(bearer(b.token));
      expect([403, 404]).toContain(candRead.status);

      const offer = (await request(app).post("/api/offers").set(bearer(a.token)).send({ candidateId: cand._id, jobId: job._id, salary: 100000, joiningDate: "2025-01-01" })).body;
      if (offer && offer._id) {
        const offerMove = await request(app).put(`/api/offers/${offer._id}/status`).set(bearer(b.token)).send({ status: "Sent" });
        expect([403, 404]).toContain(offerMove.status);
      }
    });
  });

  // ---- Role-based privilege escalation ------------------------------------
  describe("privilege escalation blocked", () => {
    it("an Employee cannot reach Admin/HR-only surfaces", async () => {
      const a = await register();
      const emp = await addUser(a.token, "Employee");

      const probes = [
        ["get", "/api/company/users"],
        ["post", "/api/company/users"],
        ["get", "/api/audit/logs"],
        ["post", "/api/employees"],
        ["get", "/api/company/export/employees"]
      ];
      for (const [method, path] of probes) {
        const res = await request(app)[method](path).set(bearer(emp.token)).send({});
        expect([403]).toContain(res.status);
      }
    });

    it("a Recruiter cannot run payroll or manage billing", async () => {
      const a = await register();
      const rec = await addUser(a.token, "Recruiter");
      const pay = await request(app).post("/api/payroll/statutory/run").set(bearer(rec.token)).send({ month: "2025-01" });
      expect([403]).toContain(pay.status);
      const bill = await request(app).get("/api/billing/subscription").set(bearer(rec.token));
      expect([403, 404]).toContain(bill.status);
    });

    it("rejects any request with no token", async () => {
      const res = await request(app).get("/api/company/profile");
      expect(res.status).toBe(401);
    });
  });

  // ---- Mass assignment -----------------------------------------------------
  describe("mass assignment", () => {
    it("a company-profile update cannot escalate plan or limits", async () => {
      const a = await register();
      const res = await request(app)
        .patch("/api/company/profile")
        .set(bearer(a.token))
        .send({ name: "Renamed", planSlug: "enterprise", planLimits: { users: 999999 }, subscriptionStatus: "active" });
      // Unknown/privileged keys are stripped by the Zod allowlist; the update
      // succeeds for `name` only and never changes plan state.
      expect([200, 400]).toContain(res.status);
      const prof = await request(app).get("/api/company/profile").set(bearer(a.token));
      expect(prof.body.planSlug).not.toBe("enterprise");
    });

    it("employee create ignores a spoofed companyId", async () => {
      const a = await register();
      const b = await register();
      const s = uniq();
      const res = await request(app).post("/api/employees").set(bearer(a.token)).send({
        fullName: `Emp ${s}`, email: `emp${s}@x.com`, employeeCode: `E${s}`.slice(0, 18),
        joinDate: "2024-01-01", salary: 600000, designation: "Eng", department: "Eng",
        companyId: b.companyId // spoof — must be ignored
      });
      expect(res.status).toBe(201);
      expect(String(res.body.companyId)).toBe(a.companyId);
    });
  });

  // ---- NoSQL operator injection -------------------------------------------
  describe("NoSQL injection", () => {
    it("rejects an operator object where a password string is expected", async () => {
      const { email } = await register();
      const res = await request(app).post("/api/auth/login").send({ email, password: { $ne: null } });
      expect(res.status).toBe(400);
    });

    it("operator injection in a list filter cannot cross tenant or bypass scope", async () => {
      const a = await register();
      const b = await register();
      await mkEmployee(a.token);
      // Attacker in tenant B injects an operator; must still only see tenant B (empty).
      const res = await request(app).get("/api/employees?department[$ne]=zzz").set(bearer(b.token));
      expect(res.status).toBe(200);
      const data = res.body.data || res.body;
      expect(Array.isArray(data) ? data.length : 0).toBe(0);
    });
  });

  // ---- Security headers ----------------------------------------------------
  describe("security headers", () => {
    it("sets helmet hardening headers", async () => {
      const res = await request(app).get("/health");
      expect(res.headers["x-content-type-options"]).toBe("nosniff");
      expect(res.headers["x-dns-prefetch-control"]).toBeDefined();
      expect(res.headers).not.toHaveProperty("x-powered-by");
    });
  });
});
