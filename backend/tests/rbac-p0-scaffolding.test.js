const request = require("supertest");
const app = require("../src/app");
const User = require("../src/models/User");
const Job = require("../src/models/Job");
const Candidate = require("../src/models/Candidate");
const OfferLetter = require("../src/models/OfferLetter");
const { createRequestIfConfigured } = require("../src/services/approvalEngine");
const { connectTestDb, clearTestDb, closeTestDb } = require("./helpers/testDb");

const authHeader = (token) => ({ Authorization: `Bearer ${token}` });

const registerCompany = async () => {
  const res = await request(app).post("/api/auth/register-company-admin").send({
    companyName: "RBAC Co",
    adminName: "Admin",
    email: "admin@rbac.com",
    password: "Password123!"
  });
  expect(res.status).toBe(201);
  return res;
};

const makeHrUser = async (companyId) => {
  const bcrypt = require("bcryptjs");
  await User.create({
    companyId,
    name: "HR Person",
    email: "hr@rbac.com",
    password: await bcrypt.hash("Password123!", 10),
    role: "HR"
  });
  const login = await request(app).post("/api/auth/login").send({ email: "hr@rbac.com", password: "Password123!" });
  return login.body.token;
};

const seedCandidate = async (companyId, stage = "Interview") => {
  const job = await Job.create({ companyId, title: "Engineer", description: "Build things" });
  const candidate = await Candidate.create({
    companyId,
    jobId: job._id,
    fullName: "Jane Doe",
    email: "jane@applicant.com",
    stage
  });
  return { job, candidate };
};

describe("RBAC P0 — dormant scaffolding (no behaviour change)", () => {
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

  it("Candidate.sourcedBy defaults to null; Job.assignedRecruiters defaults to []", async () => {
    const reg = await registerCompany();
    const { job, candidate } = await seedCandidate(reg.body.user.companyId);
    expect(candidate.sourcedBy).toBeNull();
    expect(Array.isArray(job.assignedRecruiters)).toBe(true);
    expect(job.assignedRecruiters).toHaveLength(0);
  });

  it("Job accepts a list of assigned recruiters", async () => {
    const reg = await registerCompany();
    const companyId = reg.body.user.companyId;
    const r1 = await User.create({ companyId, name: "R1", email: "r1@rbac.com", password: "x".repeat(60), role: "Recruiter" });
    const r2 = await User.create({ companyId, name: "R2", email: "r2@rbac.com", password: "x".repeat(60), role: "Recruiter" });
    const job = await Job.create({ companyId, title: "SRE", description: "Ops", assignedRecruiters: [r1._id, r2._id] });
    const fetched = await Job.findById(job._id).lean();
    expect(fetched.assignedRecruiters.map(String)).toEqual([String(r1._id), String(r2._id)]);
  });

  it("dormant offer finalizer: a configured offer chain generates a Draft OfferLetter on final approval", async () => {
    const reg = await registerCompany();
    const adminToken = reg.body.token;
    const companyId = reg.body.user.companyId;
    const hrToken = await makeHrUser(companyId);
    const { candidate } = await seedCandidate(companyId);

    // Configure a 2-step offer chain: HR then Admin (uses the generic engine).
    const chain = await request(app)
      .put("/api/approvals/chains/offer")
      .set(authHeader(adminToken))
      .send({ steps: [{ order: 1, approverRole: "HR" }, { order: 2, approverRole: "Admin" }] });
    expect(chain.status).toBe(200);

    // Recruiter's proposal is carried in metadata (P4 will add the route that does this).
    const req = await createRequestIfConfigured({
      companyId,
      entityType: "offer",
      entityId: candidate._id,
      requestedBy: reg.body.user.id,
      metadata: {
        candidateId: String(candidate._id),
        offeredRole: "Engineer",
        ctc: 1800000,
        joiningDate: "2026-09-01",
        content: "We are pleased to offer you the role."
      }
    });
    expect(req).toBeTruthy();

    // HR approves step 1, Admin approves step 2 → finalized.
    const s1 = await request(app).post(`/api/approvals/${req._id}/act`).set(authHeader(hrToken)).send({ decision: "Approved" });
    expect(s1.status).toBe(200);
    expect(s1.body.finalized).toBe(false);
    const s2 = await request(app).post(`/api/approvals/${req._id}/act`).set(authHeader(adminToken)).send({ decision: "Approved" });
    expect(s2.status).toBe(200);
    expect(s2.body.finalized).toBe(true);

    // The finalizer created the offer letter.
    const offers = await OfferLetter.find({ companyId, candidateId: candidate._id }).lean();
    expect(offers).toHaveLength(1);
    expect(offers[0].status).toBe("Draft");
    expect(offers[0].offeredRole).toBe("Engineer");
    expect(offers[0].ctc).toBe(1800000);
  });

  it("dormant offer finalizer: a rejected offer request creates no OfferLetter", async () => {
    const reg = await registerCompany();
    const adminToken = reg.body.token;
    const companyId = reg.body.user.companyId;
    const hrToken = await makeHrUser(companyId);
    const { candidate } = await seedCandidate(companyId);

    await request(app)
      .put("/api/approvals/chains/offer")
      .set(authHeader(adminToken))
      .send({ steps: [{ order: 1, approverRole: "HR" }, { order: 2, approverRole: "Admin" }] });

    const req = await createRequestIfConfigured({
      companyId,
      entityType: "offer",
      entityId: candidate._id,
      requestedBy: reg.body.user.id,
      metadata: { candidateId: String(candidate._id), offeredRole: "Engineer", ctc: 1000000, joiningDate: "2026-09-01", content: "x" }
    });

    const rej = await request(app).post(`/api/approvals/${req._id}/act`).set(authHeader(hrToken)).send({ decision: "Rejected" });
    expect(rej.body.finalized).toBe(true);
    expect(rej.body.request.status).toBe("Rejected");

    const offers = await OfferLetter.find({ companyId, candidateId: candidate._id }).lean();
    expect(offers).toHaveLength(0);
  });

  it("existing direct offer-create route still works (backward compatible)", async () => {
    const reg = await registerCompany();
    const companyId = reg.body.user.companyId;
    const { candidate } = await seedCandidate(companyId);
    const res = await request(app)
      .post("/api/offers")
      .set(authHeader(reg.body.token))
      .send({ candidateId: candidate._id, offeredRole: "Engineer", ctc: 1500000, joiningDate: "2026-09-01", content: "Offer body" });
    expect(res.status).toBe(201);
    expect(res.body.status).toBe("Draft");
  });
});
