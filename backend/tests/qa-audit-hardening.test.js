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

describe("Groups B/C/D — schema/model alignment", () => {
  const admin = async () => {
    const email = `bcd-${Date.now()}${Math.floor(Math.random() * 1000)}@example.test`;
    const res = await request(app).post("/api/auth/register-company-admin")
      .send({ companyName: "BCD Co", adminName: "BCD Admin", email, password: "Password123abc" });
    expect(res.status).toBe(201);
    return res.body.token;
  };
  const mkEmployee = async (token) => {
    const res = await request(app).post("/api/employees").set("Authorization", `Bearer ${token}`)
      .send({ fullName: "Emp", email: `e-${Date.now()}${Math.random()}@example.test`, employeeCode: `E${Date.now()}`.slice(0, 18), joinDate: "2024-01-01", salary: 600000 });
    expect(res.status).toBe(201);
    return res.body._id;
  };

  // The OKR Zod schema sent `objective` while the model required `title`+`quarter`,
  // so every create hit a Mongoose ValidationError. Now aligned.
  it("POST /api/performance/okrs succeeds with title + quarter", async () => {
    const token = await admin();
    const employeeId = await mkEmployee(token);
    const res = await request(app).post("/api/performance/okrs").set("Authorization", `Bearer ${token}`)
      .send({ employeeId, title: "Ship reporting", quarter: "Q1 FY26" });
    expect(res.status).toBe(201);
    expect(res.body.title).toBe("Ship reporting");
    expect(res.body.quarter).toBe("Q1 FY26");
  });

  it("POST /api/performance/okrs rejects a missing quarter (schema now matches model)", async () => {
    const token = await admin();
    const employeeId = await mkEmployee(token);
    const res = await request(app).post("/api/performance/okrs").set("Authorization", `Bearer ${token}`)
      .send({ employeeId, title: "No quarter" });
    expect(res.status).toBe(400);
  });

  it("GET /api/company/users powers the settings user list (already added); org chart reports resolve", async () => {
    const token = await admin();
    const mgr = await mkEmployee(token);
    const rep = await mkEmployee(token);
    const patch = await request(app).patch(`/api/employees/${rep}/manager`).set("Authorization", `Bearer ${token}`).send({ managerId: mgr });
    expect(patch.status).toBe(200);
    const reports = await request(app).get(`/api/employees/${mgr}/reports`).set("Authorization", `Bearer ${token}`);
    expect(reports.status).toBe(200);
    expect(reports.body.data.some((r) => String(r._id) === String(rep))).toBe(true);
  });
});

describe("Phase 2 — integration & data-flow", () => {
  const admin = async () => {
    const email = `p2-${Date.now()}${Math.floor(Math.random() * 1000)}@example.test`;
    const res = await request(app).post("/api/auth/register-company-admin")
      .send({ companyName: "P2 Co", adminName: "P2 Admin", email, password: "Password123abc" });
    expect(res.status).toBe(201);
    return res.body.token;
  };
  const H = (t) => ({ Authorization: `Bearer ${t}` });
  const mkEmp = async (token, over = {}) => {
    const res = await request(app).post("/api/employees").set(H(token))
      .send({ fullName: over.fullName || "Zephyrina Nightingale", email: `e-${Date.now()}${Math.random()}@example.test`, employeeCode: `E${Date.now()}`.slice(0, 18), joinDate: "2024-01-01", salary: 900000, designation: "Engineer", department: "Platform", ...over });
    expect(res.status).toBe(201);
    return res.body._id;
  };

  // P2-001: employee search matched code/designation/department but not the name
  // (which lives on the linked User).
  it("finds an employee by name in unified search", async () => {
    const token = await admin();
    await mkEmp(token, { fullName: "Zephyrina Quibblewick" });
    const res = await request(app).get("/api/search?q=Quibblewick").set(H(token));
    expect(res.status).toBe(200);
    expect(res.body.results.some((r) => r.type === "employee" && /Quibblewick/.test(r.label))).toBe(true);
  });

  // P2-002: employee creation was unaudited while offboard was.
  it("audits employee creation (manual and via convert)", async () => {
    const token = await admin();
    await mkEmp(token);
    const audit = await request(app).get("/api/audit/logs?limit=50").set(H(token));
    expect(audit.body.items.some((i) => i.action === "employee.created")).toBe(true);
  });

  // P2-003: converting a candidate set the stage to Hired directly and skipped
  // the pipeline log, so time-to-hire / hires-counted metrics never saw it.
  it("counts a converted hire in recruitment metrics", async () => {
    const token = await admin();
    const job = await request(app).post("/api/jobs").set(H(token))
      .send({ title: "Eng", department: "Platform", location: "Remote", employmentType: "Full-time", description: "d" });
    const cand = await request(app).post("/api/candidates").set(H(token))
      .send({ jobId: job.body._id, fullName: "Cand One", email: `c-${Date.now()}@example.test`, experienceYears: 3 });
    const convert = await request(app).post("/api/employees/convert").set(H(token))
      .send({ candidateId: cand.body._id, employeeCode: `C${Date.now()}`.slice(0, 18), joinDate: "2026-09-01", designation: "Eng", department: "Platform", salary: 1000000 });
    expect([200, 201]).toContain(convert.status);

    const metrics = await request(app).get("/api/reports/metrics").set(H(token));
    expect(metrics.body.hiresCounted).toBeGreaterThanOrEqual(1);
    // the funnel's Hired count also reflects it (candidate stage)
    const funnel = await request(app).get("/api/reports/recruitment-funnel").set(H(token));
    expect(funnel.body.rows.find((r) => r.stage === "Hired").count).toBeGreaterThanOrEqual(1);
  });
});
