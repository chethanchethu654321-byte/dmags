const request = require("supertest");
const app = require("../src/app");
const User = require("../src/models/User");
const Job = require("../src/models/Job");
const Candidate = require("../src/models/Candidate");
const { connectTestDb, clearTestDb, closeTestDb } = require("./helpers/testDb");

const authHeader = (token) => ({ Authorization: `Bearer ${token}` });

const registerCompany = async () => {
  const res = await request(app).post("/api/auth/register-company-admin").send({
    companyName: "Attrib Co",
    adminName: "Admin",
    email: "admin@attrib.com",
    password: "Password123!"
  });
  expect(res.status).toBe(201);
  return res;
};

const makeUser = async (companyId, role, email) => {
  const bcrypt = require("bcryptjs");
  const user = await User.create({
    companyId,
    name: `${role} User`,
    email,
    password: await bcrypt.hash("Password123!", 10),
    role
  });
  const login = await request(app).post("/api/auth/login").send({ email, password: "Password123!" });
  return { user, token: login.body.token };
};

describe("RBAC P1 — candidate sourcing attribution", () => {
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

  it("attributes a created candidate to the acting recruiter and surfaces it on the profile", async () => {
    const reg = await registerCompany();
    const companyId = reg.body.user.companyId;
    const recruiter = await makeUser(companyId, "Recruiter", "rec@attrib.com");
    const job = await Job.create({ companyId, title: "Engineer", description: "Build things" });

    const create = await request(app)
      .post("/api/candidates")
      .set(authHeader(recruiter.token))
      .send({ jobId: job._id, fullName: "Jane Doe", email: "jane@applicant.com" });
    expect(create.status).toBe(201);

    // Stored attribution equals the acting recruiter.
    const stored = await Candidate.findById(create.body._id).lean();
    expect(String(stored.sourcedBy)).toBe(String(recruiter.user._id));

    // And it is surfaced (populated) on the profile endpoint.
    const profile = await request(app).get(`/api/candidates/${create.body._id}`).set(authHeader(recruiter.token));
    expect(profile.status).toBe(200);
    expect(profile.body.candidate.sourcedBy).toMatchObject({ name: "Recruiter User", email: "rec@attrib.com" });
  });

  it("ignores a client-supplied sourcedBy (anti-spoof) — the actor is authoritative", async () => {
    const reg = await registerCompany();
    const companyId = reg.body.user.companyId;
    const recruiter = await makeUser(companyId, "Recruiter", "rec@attrib.com");
    const otherRecruiter = await makeUser(companyId, "Recruiter", "other@attrib.com");
    const job = await Job.create({ companyId, title: "Engineer", description: "Build things" });

    const create = await request(app)
      .post("/api/candidates")
      .set(authHeader(recruiter.token))
      // Attempt to attribute the candidate to a different recruiter via the body.
      .send({ jobId: job._id, fullName: "Jane Doe", email: "jane@applicant.com", sourcedBy: String(otherRecruiter.user._id) });
    expect(create.status).toBe(201);

    const stored = await Candidate.findById(create.body._id).lean();
    expect(String(stored.sourcedBy)).toBe(String(recruiter.user._id));
    expect(String(stored.sourcedBy)).not.toBe(String(otherRecruiter.user._id));
  });

  it("attributes every candidate created through bulk upload to the actor", async () => {
    const reg = await registerCompany();
    const companyId = reg.body.user.companyId;
    const recruiter = await makeUser(companyId, "Recruiter", "rec@attrib.com");
    const job = await Job.create({ companyId, title: "Engineer", description: "Build things" });

    const bulk = await request(app)
      .post("/api/candidates/bulk-upload")
      .set(authHeader(recruiter.token))
      .send({
        candidates: [
          { jobId: job._id, fullName: "A One", email: "a1@applicant.com" },
          { jobId: job._id, fullName: "B Two", email: "b2@applicant.com" }
        ]
      });
    expect(bulk.status).toBe(200);
    expect(bulk.body.created).toBe(2);

    const stored = await Candidate.find({ companyId }).lean();
    expect(stored).toHaveLength(2);
    for (const c of stored) {
      expect(String(c.sourcedBy)).toBe(String(recruiter.user._id));
    }
  });

  it("handles legacy candidates with no sourcedBy (backward compatible)", async () => {
    const reg = await registerCompany();
    const companyId = reg.body.user.companyId;
    const job = await Job.create({ companyId, title: "Engineer", description: "Build things" });
    // Simulate a pre-P1 candidate: created directly, no sourcedBy.
    const legacy = await Candidate.create({ companyId, jobId: job._id, fullName: "Old Rec", email: "old@applicant.com" });

    const profile = await request(app).get(`/api/candidates/${legacy._id}`).set(authHeader(reg.body.token));
    expect(profile.status).toBe(200);
    expect(profile.body.candidate.sourcedBy).toBeNull();
  });
});
