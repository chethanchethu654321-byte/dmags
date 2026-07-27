/* RBAC P5 — per-recruiter performance analytics. Attributed via
   Candidate.sourcedBy. Admin/HR Manager see all recruiters; a recruiter sees
   only their own row. */
const request = require("supertest");
const app = require("../src/app");
const Job = require("../src/models/Job");
const Candidate = require("../src/models/Candidate");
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
  const c = await request(app).post("/api/company/users").set(bearer(adminToken)).send({ name: `${role}${s}`, email, password: "Password123!", role });
  expect(c.status).toBe(201);
  const l = await request(app).post("/api/auth/login").send({ email, password: "Password123!" });
  return { id: String(c.body._id || c.body.id), name: `${role}${s}`, token: l.body.token };
};

const addCandidate = async (recToken, jobId) => {
  const res = await request(app).post("/api/candidates").set(bearer(recToken)).send({ jobId, fullName: `Cand ${uniq()}`, email: `c${uniq()}@x.com` });
  expect(res.status).toBe(201);
  return res.body;
};

const perf = (token, qs = "") => request(app).get(`/api/reports/recruiter-performance${qs}`).set(bearer(token));

describe("RBAC P5 — per-recruiter performance analytics", () => {
  beforeAll(async () => {
    process.env.JWT_SECRET = "p5-secret";
    await connectTestDb();
  });
  afterEach(async () => clearTestDb());
  afterAll(async () => closeTestDb());

  const seedScenario = async () => {
    const a = await register();
    const r1 = await addUser(a.token, "Recruiter");
    const r2 = await addUser(a.token, "Recruiter");
    const job = await Job.create({ companyId: a.companyId, title: "Engineer", description: "d" });

    // r1 sources 3 candidates; one is hired; one gets an offer.
    const c1 = await addCandidate(r1.token, job._id);
    const c2 = await addCandidate(r1.token, job._id);
    await addCandidate(r1.token, job._id);
    await Candidate.updateOne({ _id: c1._id }, { $set: { stage: "Hired" } });
    const offer = await request(app).post("/api/offers").set(bearer(a.token)).send({ candidateId: c2._id, offeredRole: "Engineer", ctc: 1000000, joiningDate: "2026-09-01", content: "x" });
    expect(offer.status).toBe(201);

    // r2 sources 1 candidate.
    await addCandidate(r2.token, job._id);

    // A legacy candidate with no sourcing recruiter must be excluded.
    await Candidate.create({ companyId: a.companyId, jobId: job._id, fullName: "Legacy", email: `legacy${uniq()}@x.com` });

    return { a, r1, r2 };
  };

  it("Admin sees every recruiter with correct sourced/hired/offer/conversion figures", async () => {
    const { a, r1, r2 } = await seedScenario();
    const res = await perf(a.token);
    expect(res.status).toBe(200);
    expect(res.body.scope).toBe("all");

    const byId = Object.fromEntries(res.body.rows.map((r) => [r.recruiterId, r]));
    expect(Object.keys(byId).sort()).toEqual([r1.id, r2.id].sort());

    expect(byId[r1.id]).toMatchObject({ candidatesAdded: 3, hired: 1, offers: 1, conversionRate: 33.3 });
    expect(byId[r2.id]).toMatchObject({ candidatesAdded: 1, hired: 0, offers: 0, conversionRate: 0 });
  });

  it("a recruiter sees only their own row (self-view)", async () => {
    const { r1, r2 } = await seedScenario();

    const own = await perf(r1.token);
    expect(own.status).toBe(200);
    expect(own.body.scope).toBe("self");
    expect(own.body.rows).toHaveLength(1);
    expect(own.body.rows[0].recruiterId).toBe(r1.id);
    expect(own.body.rows[0].candidatesAdded).toBe(3);

    const otherView = await perf(r2.token);
    expect(otherView.body.rows).toHaveLength(1);
    expect(otherView.body.rows[0].recruiterId).toBe(r2.id);
  });

  it("HR Manager sees all recruiters", async () => {
    const { a } = await seedScenario();
    const hr = await addUser(a.token, "HR");
    const res = await perf(hr.token);
    expect(res.status).toBe(200);
    expect(res.body.scope).toBe("all");
    expect(res.body.rows.length).toBe(2);
  });

  it("supports CSV export", async () => {
    const { a } = await seedScenario();
    const res = await perf(a.token, "?format=csv");
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("text/csv");
    expect(res.text).toContain("Recruiter");
    expect(res.text).toContain("Conversion %");
  });
});
