const request = require("supertest");
const app = require("../src/app");
const User = require("../src/models/User");
const Company = require("../src/models/Company");
const { connectTestDb, clearTestDb, closeTestDb } = require("./helpers/testDb");

const PLATFORM_KEY = "phase3-platform-admin-key-0123456789";
const authHeader = (token) => ({ Authorization: `Bearer ${token}` });

const registerCompany = async (overrides = {}) => {
  const res = await request(app).post("/api/auth/register-company-admin").send({
    companyName: "Sec3 Co",
    adminName: "Admin",
    email: "admin@sec3.com",
    password: "Password123!",
    ...overrides
  });
  expect(res.status).toBe(201);
  return res;
};

const createJob = async (token) => {
  const res = await request(app)
    .post("/api/jobs")
    .set(authHeader(token))
    .send({ title: "Engineer", description: "Build things", department: "Eng" });
  expect(res.status).toBe(201);
  return res.body;
};

describe("Phase 3: security & correctness gate", () => {
  beforeAll(async () => {
    process.env.JWT_SECRET = "qa-secret";
    process.env.PLATFORM_ADMIN_KEY = PLATFORM_KEY;
    await connectTestDb();
  });

  afterEach(async () => {
    await clearTestDb();
    delete process.env.CORS_ORIGINS;
    delete process.env.REQUIRE_EMAIL_VERIFICATION;
  });

  afterAll(async () => {
    delete process.env.PLATFORM_ADMIN_KEY;
    await closeTestDb();
  });

  describe("mass assignment (TOS-001)", () => {
    it("strips client-supplied system fields on candidate create (stage/aiScore ignored)", async () => {
      const reg = await registerCompany();
      const job = await createJob(reg.body.token);

      const res = await request(app)
        .post("/api/candidates")
        .set(authHeader(reg.body.token))
        .send({
          jobId: job._id,
          fullName: "Injector",
          email: "inject@x.com",
          stage: "Hired", // must be ignored — server owns stage
          aiScore: 999, // must be ignored — server computes it
          companyId: "0123456789abcdef01234567" // must be ignored
        });
      expect(res.status).toBe(201);
      expect(res.body.stage).toBe("Applied");
      expect(res.body.aiScore).not.toBe(999);
      expect(String(res.body.companyId)).toBe(String(reg.body.user.companyId));
    });

    it("ignores an injected companyId on job update", async () => {
      const reg = await registerCompany();
      const job = await createJob(reg.body.token);
      const res = await request(app)
        .put(`/api/jobs/${job._id}`)
        .set(authHeader(reg.body.token))
        .send({ title: "Renamed", companyId: "0123456789abcdef01234567" });
      expect(res.status).toBe(200);
      expect(String(res.body.companyId)).toBe(String(reg.body.user.companyId));
      expect(res.body.title).toBe("Renamed");
    });
  });

  describe("validation → 400 (TOS-009)", () => {
    it("returns 400 with field errors when required job fields are missing", async () => {
      const reg = await registerCompany();
      const res = await request(app).post("/api/jobs").set(authHeader(reg.body.token)).send({});
      expect(res.status).toBe(400);
      expect(res.body.message).toBe("Validation failed");
      expect(Array.isArray(res.body.errors)).toBe(true);
    });

    it("rejects an invalid email on candidate create with 400", async () => {
      const reg = await registerCompany();
      const job = await createJob(reg.body.token);
      const res = await request(app)
        .post("/api/candidates")
        .set(authHeader(reg.body.token))
        .send({ jobId: job._id, fullName: "Bad Email", email: "not-an-email" });
      expect(res.status).toBe(400);
    });
  });

  describe("status state machines (TOS-010)", () => {
    it("rejects an illegal offer transition (Draft → Accepted)", async () => {
      const reg = await registerCompany();
      const job = await createJob(reg.body.token);
      const cand = await request(app)
        .post("/api/candidates")
        .set(authHeader(reg.body.token))
        .send({ jobId: job._id, fullName: "Offeree", email: "offeree@x.com" });
      const offer = await request(app)
        .post("/api/offers")
        .set(authHeader(reg.body.token))
        .send({
          candidateId: cand.body._id,
          offeredRole: "Engineer",
          ctc: 100000,
          joiningDate: "2026-09-01",
          content: "Offer letter body"
        });
      expect(offer.status).toBe(201);

      const illegal = await request(app)
        .put(`/api/offers/${offer.body._id}/status`)
        .set(authHeader(reg.body.token))
        .send({ status: "Accepted" });
      expect(illegal.status).toBe(409);

      const legal = await request(app)
        .put(`/api/offers/${offer.body._id}/status`)
        .set(authHeader(reg.body.token))
        .send({ status: "Sent" });
      expect(legal.status).toBe(200);

      const accept = await request(app)
        .put(`/api/offers/${offer.body._id}/status`)
        .set(authHeader(reg.body.token))
        .send({ status: "Accepted" });
      expect(accept.status).toBe(200);
    });
  });

  describe("atomic plan enforcement (TOS-003)", () => {
    it("releases reserved capacity when a create fails validation", async () => {
      const reg = await registerCompany();
      await Company.findByIdAndUpdate(reg.body.user.companyId, { $set: { "planLimits.jobs": 1 } });

      // A failing create (missing fields) must not permanently consume the slot.
      const bad = await request(app).post("/api/jobs").set(authHeader(reg.body.token)).send({});
      expect(bad.status).toBe(400);

      // The one allowed slot is still available.
      const ok = await createJob(reg.body.token);
      expect(ok._id).toBeDefined();

      // And the next one is correctly blocked.
      const blocked = await request(app)
        .post("/api/jobs")
        .set(authHeader(reg.body.token))
        .send({ title: "Second", description: "d", department: "Eng" });
      expect(blocked.status).toBe(403);
      expect(blocked.body.code).toBe("PLAN_LIMIT_REACHED");
    });
  });

  describe("CSRF / origin defense (TOS-002)", () => {
    it("blocks a cookie-bearing mutation with a disallowed Origin, but allows Bearer-only", async () => {
      const reg = await registerCompany();
      process.env.CORS_ORIGINS = "https://app.talentos.example";

      // Login to obtain the refresh cookie.
      const login = await request(app)
        .post("/api/auth/login")
        .send({ email: "admin@sec3.com", password: "Password123!" });
      const cookie = (login.headers["set-cookie"] || []).find((c) => c.startsWith("talentos_rt="));
      expect(cookie).toBeDefined();
      const rt = cookie.split(";")[0];

      // Cookie present + bad Origin → blocked.
      const blocked = await request(app)
        .post("/api/jobs")
        .set(authHeader(login.body.token))
        .set("Cookie", rt)
        .set("Origin", "https://evil.example")
        .send({ title: "X", description: "d", department: "Eng" });
      expect(blocked.status).toBe(403);

      // Bearer only (no cookie) → allowed even with no Origin (not CSRF-exploitable).
      const allowed = await request(app)
        .post("/api/jobs")
        .set(authHeader(login.body.token))
        .send({ title: "Y", description: "d", department: "Eng" });
      expect(allowed.status).toBe(201);

      // Cookie present + allowed Origin → allowed.
      const okOrigin = await request(app)
        .post("/api/jobs")
        .set(authHeader(login.body.token))
        .set("Cookie", rt)
        .set("Origin", "https://app.talentos.example")
        .send({ title: "Z", description: "d", department: "Eng" });
      expect(okOrigin.status).toBe(201);
    });
  });

  describe("email verification gate (TOS-019)", () => {
    it("blocks sensitive actions for unverified users when enforcement is on", async () => {
      const reg = await registerCompany();
      process.env.REQUIRE_EMAIL_VERIFICATION = "1";

      const blocked = await request(app)
        .post("/api/company/users")
        .set(authHeader(reg.body.token))
        .send({ name: "New", email: "new@sec3.com", password: "Password123!x", role: "HR" });
      expect(blocked.status).toBe(403);
      expect(blocked.body.code).toBe("EMAIL_NOT_VERIFIED");

      // Verify the admin, then the same action succeeds.
      await User.findByIdAndUpdate(reg.body.user.id, { $set: { emailVerifiedAt: new Date() } });
      const ok = await request(app)
        .post("/api/company/users")
        .set(authHeader(reg.body.token))
        .send({ name: "New", email: "new@sec3.com", password: "Password123!x", role: "HR" });
      expect(ok.status).toBe(201);
    });
  });

  describe("platform token login (TOS-024)", () => {
    it("exchanges the master key for a short-lived token that authorizes platform routes", async () => {
      await registerCompany();

      const badLogin = await request(app).post("/api/platform/login").send({ key: "wrong" });
      expect(badLogin.status).toBe(403);

      const login = await request(app).post("/api/platform/login").send({ key: PLATFORM_KEY });
      expect(login.status).toBe(200);
      expect(login.body.token).toBeDefined();

      // Token works as Bearer, no master key in the request.
      const list = await request(app).get("/api/platform/tenants").set(authHeader(login.body.token));
      expect(list.status).toBe(200);
      expect(list.body.total).toBe(1);

      // A random Bearer token is rejected.
      const forged = await request(app).get("/api/platform/tenants").set(authHeader("not-a-real-token"));
      expect(forged.status).toBe(403);
    });
  });

  describe("resume upload hardening (TOS-022)", () => {
    it("rejects a file whose bytes do not match the claimed PDF type", async () => {
      const reg = await registerCompany();
      const res = await request(app)
        .post("/api/ai/resume-parse-file")
        .set(authHeader(reg.body.token))
        .attach("file", Buffer.from("this is not a pdf"), { filename: "fake.pdf", contentType: "application/pdf" });
      expect(res.status).toBe(400);
    });
  });
});
