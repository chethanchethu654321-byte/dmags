/* RBAC P3 — job → recruiter assignment. HR Manager assigns multiple recruiters
   to a job (reassignable anytime); newly-added recruiters are notified; a
   recruiter sees only their own assigned jobs and cannot assign. */
const request = require("supertest");
const app = require("../src/app");
const Job = require("../src/models/Job");
const Notification = require("../src/models/Notification");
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
  const c = await request(app).post("/api/company/users").set(bearer(adminToken)).send({ name: `U${s}`, email, password: "Password123!", role });
  expect(c.status).toBe(201);
  const l = await request(app).post("/api/auth/login").send({ email, password: "Password123!" });
  return { id: String(c.body._id || c.body.id || c.body.user?.id), token: l.body.token };
};

const mkJob = async (token, title = "Engineer") =>
  (await request(app).post("/api/jobs").set(bearer(token)).send({ title, description: "d", department: "Eng" })).body;

const notifCount = (companyId, userId) =>
  Notification.countDocuments({ companyId, userId, type: "job.assigned" });

describe("RBAC P3 — job → recruiter assignment", () => {
  beforeAll(async () => {
    process.env.JWT_SECRET = "p3-secret";
    await connectTestDb();
  });
  afterEach(async () => clearTestDb());
  afterAll(async () => closeTestDb());

  it("HR Manager assigns multiple recruiters; each newly-added is notified", async () => {
    const a = await register();
    const hr = await addUser(a.token, "HR");
    const r1 = await addUser(a.token, "Recruiter");
    const r2 = await addUser(a.token, "Recruiter");
    const job = await mkJob(a.token);

    const res = await request(app).put(`/api/jobs/${job._id}/recruiters`).set(bearer(hr.token)).send({ recruiterIds: [r1.id, r2.id] });
    expect(res.status).toBe(200);
    expect(res.body.assignedRecruiters.map((r) => String(r._id)).sort()).toEqual([r1.id, r2.id].sort());

    expect(await notifCount(a.companyId, r1.id)).toBe(1);
    expect(await notifCount(a.companyId, r2.id)).toBe(1);
  });

  it("reassignment replaces the set and notifies only the newly-added recruiter", async () => {
    const a = await register();
    const r1 = await addUser(a.token, "Recruiter");
    const r2 = await addUser(a.token, "Recruiter");
    const r3 = await addUser(a.token, "Recruiter");
    const job = await mkJob(a.token);

    await request(app).put(`/api/jobs/${job._id}/recruiters`).set(bearer(a.token)).send({ recruiterIds: [r1.id, r2.id] });
    // Reassign to r2 + r3: r1 removed, r3 added, r2 unchanged.
    const res = await request(app).put(`/api/jobs/${job._id}/recruiters`).set(bearer(a.token)).send({ recruiterIds: [r2.id, r3.id] });
    expect(res.status).toBe(200);
    expect(res.body.assignedRecruiters.map((r) => String(r._id)).sort()).toEqual([r2.id, r3.id].sort());

    // r2 keeps its single original notification (not re-notified); r3 gets one.
    expect(await notifCount(a.companyId, r2.id)).toBe(1);
    expect(await notifCount(a.companyId, r3.id)).toBe(1);
    expect(await notifCount(a.companyId, r1.id)).toBe(1); // its original notification persists
  });

  it("rejects assigning a non-recruiter or a cross-tenant user", async () => {
    const a = await register();
    const emp = await addUser(a.token, "Employee");
    const job = await mkJob(a.token);
    const bad = await request(app).put(`/api/jobs/${job._id}/recruiters`).set(bearer(a.token)).send({ recruiterIds: [emp.id] });
    expect(bad.status).toBe(400);

    const b = await register();
    const otherRec = await addUser(b.token, "Recruiter");
    const cross = await request(app).put(`/api/jobs/${job._id}/recruiters`).set(bearer(a.token)).send({ recruiterIds: [otherRec.id] });
    expect(cross.status).toBe(400);

    const fresh = await Job.findById(job._id).lean();
    expect(fresh.assignedRecruiters).toHaveLength(0); // nothing partially applied
  });

  it("a recruiter cannot assign recruiters (authoring is HR Manager/Admin only)", async () => {
    const a = await register();
    const rec = await addUser(a.token, "Recruiter");
    const job = await mkJob(a.token);
    const res = await request(app).put(`/api/jobs/${job._id}/recruiters`).set(bearer(rec.token)).send({ recruiterIds: [rec.id] });
    expect(res.status).toBe(403);
  });

  it("GET /api/jobs/mine returns only the caller's assigned jobs", async () => {
    const a = await register();
    const r1 = await addUser(a.token, "Recruiter");
    const r2 = await addUser(a.token, "Recruiter");
    const job1 = await mkJob(a.token, "Job One");
    const job2 = await mkJob(a.token, "Job Two");

    await request(app).put(`/api/jobs/${job1._id}/recruiters`).set(bearer(a.token)).send({ recruiterIds: [r1.id] });
    await request(app).put(`/api/jobs/${job2._id}/recruiters`).set(bearer(a.token)).send({ recruiterIds: [r2.id] });

    const mine = await request(app).get("/api/jobs/mine").set(bearer(r1.token));
    expect(mine.status).toBe(200);
    expect(mine.body.data).toHaveLength(1);
    expect(String(mine.body.data[0]._id)).toBe(String(job1._id));
  });

  it("exposes assignable recruiters to HR Manager/Admin but not to recruiters", async () => {
    const a = await register();
    const hr = await addUser(a.token, "HR");
    const rec = await addUser(a.token, "Recruiter");
    await addUser(a.token, "Recruiter");

    const asHr = await request(app).get("/api/jobs/assignable-recruiters").set(bearer(hr.token));
    expect(asHr.status).toBe(200);
    expect(asHr.body.data.length).toBe(2);
    expect(asHr.body.data.every((u) => u.name)).toBe(true);

    const asRec = await request(app).get("/api/jobs/assignable-recruiters").set(bearer(rec.token));
    expect(asRec.status).toBe(403);
  });

  it("an empty array clears all assignments", async () => {
    const a = await register();
    const r1 = await addUser(a.token, "Recruiter");
    const job = await mkJob(a.token);
    await request(app).put(`/api/jobs/${job._id}/recruiters`).set(bearer(a.token)).send({ recruiterIds: [r1.id] });
    const cleared = await request(app).put(`/api/jobs/${job._id}/recruiters`).set(bearer(a.token)).send({ recruiterIds: [] });
    expect(cleared.status).toBe(200);
    expect(cleared.body.assignedRecruiters).toHaveLength(0);
  });
});
