/**
 * Regression tests for defects found in the pre-production QA audit.
 * Each case previously returned 500 (an unhandled exception) for what is really
 * a malformed client request.
 */
const request = require("supertest");
const { connectTestDb, clearTestDb, closeTestDb } = require("./helpers/testDb");
const app = require("../src/app");

// File-level so every describe block in this file shares one connection.
beforeAll(async () => {
  process.env.JWT_SECRET = "qa-secret";
  await connectTestDb();
});
afterAll(async () => {
  await closeTestDb();
});
afterEach(async () => {
  await clearTestDb();
});

describe("QA audit hardening", () => {

  const signup = async () => {
    const email = `qa-audit-${Date.now()}@example.test`;
    const res = await request(app)
      .post("/api/auth/register-company-admin")
      .send({ companyName: "QA Audit Co", adminName: "QA Admin", email, password: "Password123abc" });
    expect(res.status).toBe(201);
    return { email, token: res.body.token };
  };

  describe("QA-001: malformed request bodies return 400, not 500", () => {
    it("rejects syntactically invalid JSON with 400", async () => {
      const { token } = await signup();
      const res = await request(app)
        .post("/api/employees")
        .set("Authorization", `Bearer ${token}`)
        .set("Content-Type", "application/json")
        .send('{"fullName": ');
      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/malformed json/i);
    });

    it.each([
      ["null literal", "null"],
      ["bare string", '"hello"']
    ])("rejects a %s body with 400", async (_label, body) => {
      const { token } = await signup();
      const res = await request(app)
        .post("/api/employees")
        .set("Authorization", `Bearer ${token}`)
        .set("Content-Type", "application/json")
        .send(body);
      expect(res.status).toBe(400);
      expect(res.status).not.toBe(500);
    });
  });

  describe("QA-002: non-string credentials are rejected before reaching Mongo", () => {
    it.each([
      ["query-operator object", { email: { $ne: null }, password: { $ne: null } }],
      ["array email", { email: ["a@b.test"], password: "Password123abc" }],
      ["numeric email", { email: 12345, password: "Password123abc" }]
    ])("rejects %s with 400 and issues no token", async (_label, payload) => {
      await signup();
      const res = await request(app).post("/api/auth/login").send(payload);
      expect(res.status).toBe(400);
      expect(res.body.token).toBeUndefined();
    });

    it("still authenticates a valid credential pair", async () => {
      const { email } = await signup();
      const res = await request(app).post("/api/auth/login").send({ email, password: "Password123abc" });
      expect(res.status).toBe(200);
      expect(res.body.token).toEqual(expect.any(String));
    });

    it("still rejects a wrong password with 401", async () => {
      const { email } = await signup();
      const res = await request(app).post("/api/auth/login").send({ email, password: "WrongPassword123" });
      expect(res.status).toBe(401);
      expect(res.body.token).toBeUndefined();
    });
  });
});

describe("Phase 1 functional certification", () => {
  const admin = async () => {
    const email = `p1-${Date.now()}${Math.floor(Math.random() * 1000)}@example.test`;
    const res = await request(app)
      .post("/api/auth/register-company-admin")
      .send({ companyName: "P1 Co", adminName: "P1 Admin", email, password: "Password123abc" });
    expect(res.status).toBe(201);
    return res.body.token;
  };

  // P1-001: metricsSummary called res.json() directly instead of the shared
  // sendReport() helper, so ?format=csv was ignored on this report alone.
  it.each([
    ["headcount"],
    ["attrition"],
    ["recruitment-funnel"],
    ["offers"],
    ["metrics"]
  ])("GET /api/reports/%s?format=csv returns CSV", async (name) => {
    const token = await admin();
    const res = await request(app).get(`/api/reports/${name}?format=csv`).set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toMatch(/text\/csv/);
  });

  it("keeps the metrics JSON shape flat for the dashboard", async () => {
    const token = await admin();
    const res = await request(app).get("/api/reports/metrics").set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(200);
    // The reports page reads these keys directly; nesting them would break it.
    expect(res.body).toEqual(
      expect.objectContaining({
        hiresCounted: expect.any(Number),
        offerAcceptanceRate: expect.any(Number),
        attritionRate: expect.any(Number),
        activeHeadcount: expect.any(Number),
        exitedCount: expect.any(Number)
      })
    );
  });
});

describe("Phase 0 follow-up — GET /company/users (enables GDPR/reset UI)", () => {
  const admin = async () => {
    const email = `cu-${Date.now()}${Math.floor(Math.random() * 1000)}@example.test`;
    const res = await request(app)
      .post("/api/auth/register-company-admin")
      .send({ companyName: "CU Co", adminName: "CU Admin", email, password: "Password123abc" });
    expect(res.status).toBe(201);
    return { token: res.body.token, email };
  };

  it("lists the tenant's users and never returns the password", async () => {
    const { token } = await admin();
    const created = await request(app)
      .post("/api/company/users")
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "Teammate", email: `mate-${Date.now()}@example.test`, password: "Password123abc", role: "HR" });
    expect(created.status).toBe(201);

    const res = await request(app).get("/api/company/users").set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.data)).toBe(true);
    expect(res.body.data.length).toBe(2); // admin + teammate
    for (const u of res.body.data) {
      expect(u).toHaveProperty("email");
      expect(u).toHaveProperty("role");
      expect(u).not.toHaveProperty("password");
    }
  });

  it("is Admin-only and tenant-scoped", async () => {
    const { token } = await admin();
    const lowEmail = `low-${Date.now()}@example.test`;
    await request(app).post("/api/company/users").set("Authorization", `Bearer ${token}`)
      .send({ name: "Low", email: lowEmail, password: "Password123abc", role: "Employee" });
    const li = await request(app).post("/api/auth/login").send({ email: lowEmail, password: "Password123abc" });
    const res = await request(app).get("/api/company/users").set("Authorization", `Bearer ${li.body.token}`);
    expect(res.status).toBe(403);

    // a second tenant cannot see the first tenant's users
    const other = await admin();
    const otherList = await request(app).get("/api/company/users").set("Authorization", `Bearer ${other.token}`);
    expect(otherList.body.data.length).toBe(1); // only its own admin
  });
});
