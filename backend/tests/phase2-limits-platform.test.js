const request = require("supertest");
const app = require("../src/app");
const Company = require("../src/models/Company");
const User = require("../src/models/User");
const Employee = require("../src/models/Employee");
const { connectTestDb, clearTestDb, closeTestDb } = require("./helpers/testDb");

const PLATFORM_KEY = "test-platform-admin-key-0123456789";

const authHeader = (token) => ({ Authorization: `Bearer ${token}` });
const platformHeader = () => ({ "x-platform-admin-key": PLATFORM_KEY });

const registerCompany = async (overrides = {}) => {
  const res = await request(app).post("/api/auth/register-company-admin").send({
    companyName: "Limit Co",
    adminName: "Admin",
    email: "admin@limit.com",
    password: "Password123!",
    ...overrides
  });
  expect(res.status).toBe(201);
  return res;
};

describe("Phase 2: plan limits, platform console, CSV export", () => {
  beforeAll(async () => {
    process.env.JWT_SECRET = "qa-secret";
    process.env.PLATFORM_ADMIN_KEY = PLATFORM_KEY;
    await connectTestDb();
  });

  afterEach(async () => {
    await clearTestDb();
  });

  afterAll(async () => {
    delete process.env.PLATFORM_ADMIN_KEY;
    await closeTestDb();
  });

  it("seeds numeric plan limits on signup and reports usage", async () => {
    const reg = await registerCompany();
    const company = await Company.findById(reg.body.user.companyId).lean();
    expect(company.planLimits.users).toBe(25);
    expect(company.planLimits.jobs).toBe(10);
    expect(company.planLimits.candidates).toBe(500);

    const usage = await request(app).get("/api/billing/usage").set(authHeader(reg.body.token));
    expect(usage.status).toBe(200);
    expect(usage.body.usage.users.current).toBe(1);
    expect(usage.body.usage.users.limit).toBe(25);
  });

  it("blocks user creation beyond the seat limit with PLAN_LIMIT_REACHED", async () => {
    const reg = await registerCompany();
    await Company.findByIdAndUpdate(reg.body.user.companyId, {
      $set: { "planLimits.users": 2 }
    });

    const first = await request(app)
      .post("/api/company/users")
      .set(authHeader(reg.body.token))
      .send({ name: "U2", email: "u2@limit.com", password: "Password123!x", role: "HR" });
    expect(first.status).toBe(201);

    const second = await request(app)
      .post("/api/company/users")
      .set(authHeader(reg.body.token))
      .send({ name: "U3", email: "u3@limit.com", password: "Password123!x", role: "HR" });
    expect(second.status).toBe(403);
    expect(second.body.code).toBe("PLAN_LIMIT_REACHED");
    expect(second.body.limit).toBe(2);
  });

  it("blocks job creation beyond the plan limit", async () => {
    const reg = await registerCompany();
    await Company.findByIdAndUpdate(reg.body.user.companyId, { $set: { "planLimits.jobs": 1 } });

    const first = await request(app)
      .post("/api/jobs")
      .set(authHeader(reg.body.token))
      .send({ title: "Job 1", description: "d", department: "Eng" });
    expect(first.status).toBe(201);

    const second = await request(app)
      .post("/api/jobs")
      .set(authHeader(reg.body.token))
      .send({ title: "Job 2", description: "d", department: "Eng" });
    expect(second.status).toBe(403);
    expect(second.body.code).toBe("PLAN_LIMIT_REACHED");
  });

  it("counts an incoming bulk candidate batch against the limit", async () => {
    const reg = await registerCompany();
    await Company.findByIdAndUpdate(reg.body.user.companyId, { $set: { "planLimits.candidates": 2 } });

    const job = await request(app)
      .post("/api/jobs")
      .set(authHeader(reg.body.token))
      .send({ title: "Job", description: "d", department: "Eng" });
    expect(job.status).toBe(201);

    const batch = [1, 2, 3].map((i) => ({
      jobId: job.body._id,
      fullName: `C${i}`,
      email: `c${i}@x.com`,
      phone: `900000000${i}`,
      skills: ["node"],
      experienceYears: 1
    }));
    const bulk = await request(app)
      .post("/api/candidates/bulk-upload")
      .set(authHeader(reg.body.token))
      .send({ candidates: batch });
    expect(bulk.status).toBe(403);
    expect(bulk.body.code).toBe("PLAN_LIMIT_REACHED");

    const smallerBulk = await request(app)
      .post("/api/candidates/bulk-upload")
      .set(authHeader(reg.body.token))
      .send({ candidates: batch.slice(0, 2) });
    expect(smallerBulk.status).toBe(200);
    expect(smallerBulk.body.created).toBe(2);
  });

  it("platform console requires the admin key and lists tenants with usage", async () => {
    const reg = await registerCompany();

    const noKey = await request(app).get("/api/platform/tenants");
    expect(noKey.status).toBe(403);

    const wrongKey = await request(app)
      .get("/api/platform/tenants")
      .set({ "x-platform-admin-key": "wrong-key-wrong-key-wrong" });
    expect(wrongKey.status).toBe(403);

    const list = await request(app).get("/api/platform/tenants").set(platformHeader());
    expect(list.status).toBe(200);
    expect(list.body.total).toBe(1);
    expect(list.body.data[0].usage.users).toBe(1);
    expect(list.body.data[0].slug).toBeDefined();

    const detail = await request(app)
      .get(`/api/platform/tenants/${reg.body.user.companyId}`)
      .set(platformHeader());
    expect(detail.status).toBe(200);
    expect(detail.body.company.name).toBe("Limit Co");
  });

  it("platform suspend blocks tenant logins-scoped API access; reactivate restores it", async () => {
    const reg = await registerCompany();
    const companyId = reg.body.user.companyId;

    const suspend = await request(app)
      .post(`/api/platform/tenants/${companyId}/active`)
      .set(platformHeader())
      .send({ isActive: false });
    expect(suspend.status).toBe(200);

    const blocked = await request(app).get("/api/company/profile").set(authHeader(reg.body.token));
    expect(blocked.status).toBe(403);

    const reactivate = await request(app)
      .post(`/api/platform/tenants/${companyId}/active`)
      .set(platformHeader())
      .send({ isActive: true });
    expect(reactivate.status).toBe(200);

    const restored = await request(app).get("/api/company/profile").set(authHeader(reg.body.token));
    expect(restored.status).toBe(200);
  });

  it("platform trial extension moves trialEndsAt forward and restores trialing status", async () => {
    const reg = await registerCompany();
    const companyId = reg.body.user.companyId;
    const before = await Company.findById(companyId).lean();

    const extend = await request(app)
      .post(`/api/platform/tenants/${companyId}/extend-trial`)
      .set(platformHeader())
      .send({ days: 30 });
    expect(extend.status).toBe(200);

    const after = await Company.findById(companyId).lean();
    const gainedMs = new Date(after.trialEndsAt) - new Date(before.trialEndsAt);
    expect(gainedMs).toBeGreaterThanOrEqual(29 * 24 * 3600 * 1000);

    const badDays = await request(app)
      .post(`/api/platform/tenants/${companyId}/extend-trial`)
      .set(platformHeader())
      .send({ days: 9999 });
    expect(badDays.status).toBe(400);
  });

  it("exports tenant employees as CSV (admin only) without leaking other tenants", async () => {
    const regA = await registerCompany();
    const regB = await registerCompany({ companyName: "Other Co", email: "admin@otherexp.com" });

    // One employee in each tenant.
    const mkEmployee = async (reg, code) => {
      const user = await User.create({
        companyId: reg.body.user.companyId,
        name: `Emp ${code}`,
        email: `${code.toLowerCase()}@exp.com`,
        password: "x".repeat(60),
        role: "Employee"
      });
      await Employee.create({
        companyId: reg.body.user.companyId,
        userId: user._id,
        employeeCode: code,
        joinDate: new Date("2026-02-02"),
        salary: 1000
      });
    };
    await mkEmployee(regA, "AAA-1");
    await mkEmployee(regB, "BBB-1");

    const res = await request(app).get("/api/company/export/employees").set(authHeader(regA.body.token));
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("text/csv");
    expect(res.text).toContain("AAA-1");
    expect(res.text).not.toContain("BBB-1");

    const unknown = await request(app).get("/api/company/export/nonsense").set(authHeader(regA.body.token));
    expect(unknown.status).toBe(400);
  });

  it("parses an uploaded TXT resume file through the AI pipeline", async () => {
    const reg = await registerCompany();
    const resume = [
      "Jane Candidate",
      "jane.candidate@example.com",
      "+91 98765 43210",
      "",
      "Skills: node, react, mongodb",
      "5 years building web platforms."
    ].join("\n");

    const res = await request(app)
      .post("/api/ai/resume-parse-file")
      .set(authHeader(reg.body.token))
      .attach("file", Buffer.from(resume, "utf8"), { filename: "resume.txt", contentType: "text/plain" });
    expect(res.status).toBe(200);
    expect(res.body.parsed.email).toBe("jane.candidate@example.com");
    expect(res.body.rawText).toContain("Jane Candidate");

    const unsupported = await request(app)
      .post("/api/ai/resume-parse-file")
      .set(authHeader(reg.body.token))
      .attach("file", Buffer.from("x"), { filename: "resume.exe", contentType: "application/octet-stream" });
    expect(unsupported.status).toBe(400);
  });

  it("parses an uploaded PDF resume file through the AI pipeline", async () => {
    const reg = await registerCompany();

    // Generate a real PDF in-memory (pdfkit is already a dependency).
    const PDFDocument = require("pdfkit");
    const pdfBuffer = await new Promise((resolve, reject) => {
      const doc = new PDFDocument();
      const chunks = [];
      doc.on("data", (c) => chunks.push(c));
      doc.on("end", () => resolve(Buffer.concat(chunks)));
      doc.on("error", reject);
      doc.text("Ravi Kumar");
      doc.text("ravi.kumar@example.com");
      doc.text("Skills: node react mongodb");
      doc.end();
    });

    const res = await request(app)
      .post("/api/ai/resume-parse-file")
      .set(authHeader(reg.body.token))
      .attach("file", pdfBuffer, { filename: "resume.pdf", contentType: "application/pdf" });
    expect(res.status).toBe(200);
    expect(res.body.rawText).toContain("Ravi Kumar");
    expect(res.body.parsed.email).toBe("ravi.kumar@example.com");
  });
});
