/* RBAC P4 — offer request -> HR Manager review -> Admin generate.
   Recruiter proposes; the OfferLetter is created only when Admin approves the
   final step. Direct generation is Admin-only. Notifications fire each hop. */
const request = require("supertest");
const app = require("../src/app");
const Job = require("../src/models/Job");
const Candidate = require("../src/models/Candidate");
const OfferLetter = require("../src/models/OfferLetter");
const ApprovalChain = require("../src/models/ApprovalChain");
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
  return { id: String(c.body._id || c.body.id), token: l.body.token };
};

const seedCandidate = async (companyId) => {
  const job = await Job.create({ companyId, title: "Engineer", description: "d" });
  const candidate = await Candidate.create({ companyId, jobId: job._id, fullName: "Jane Doe", email: `jane${uniq()}@x.com`, stage: "Interview" });
  return candidate;
};

const proposal = (candidateId) => ({
  candidateId: String(candidateId),
  offeredRole: "Engineer",
  ctc: 1800000,
  joiningDate: "2026-09-01",
  content: "We are pleased to offer you the role."
});

describe("RBAC P4 — offer request -> HR review -> Admin generate", () => {
  beforeAll(async () => {
    process.env.JWT_SECRET = "p4-secret";
    await connectTestDb();
  });
  afterEach(async () => clearTestDb());
  afterAll(async () => closeTestDb());

  it("recruiter raises a request (no OfferLetter yet); HR is notified and a chain is seeded", async () => {
    const a = await register();
    await addUser(a.token, "HR"); // an HR Manager exists to receive the review notification
    const rec = await addUser(a.token, "Recruiter");
    const cand = await seedCandidate(a.companyId);

    const res = await request(app).post("/api/offers/requests").set(bearer(rec.token)).send(proposal(cand._id));
    expect(res.status).toBe(201);
    expect(res.body.approvalRequestId).toBeTruthy();

    // No offer letter is created at request time.
    expect(await OfferLetter.countDocuments({ companyId: a.companyId })).toBe(0);
    // A default offer chain now exists.
    const chain = await ApprovalChain.findOne({ companyId: a.companyId, entityType: "offer" }).lean();
    expect(chain.steps.map((s) => s.approverRole)).toEqual(["HR", "Admin"]);
    // HR was notified.
    expect(await Notification.countDocuments({ companyId: a.companyId, type: "offer.requested" })).toBe(1);
  });

  it("full flow: recruiter -> HR approves -> Admin approves -> OfferLetter generated + recruiter notified", async () => {
    const a = await register();
    const hr = await addUser(a.token, "HR");
    const rec = await addUser(a.token, "Recruiter");
    const cand = await seedCandidate(a.companyId);

    const raise = await request(app).post("/api/offers/requests").set(bearer(rec.token)).send(proposal(cand._id));
    const reqId = raise.body.approvalRequestId;

    // HR approves step 1 -> advances (Admin notified), still pending.
    const s1 = await request(app).post(`/api/approvals/${reqId}/act`).set(bearer(hr.token)).send({ decision: "Approved" });
    expect(s1.status).toBe(200);
    expect(s1.body.finalized).toBe(false);
    expect(await Notification.countDocuments({ companyId: a.companyId, type: "offer.approval_pending" })).toBe(1);

    // Admin approves step 2 -> finalized, OfferLetter generated.
    const s2 = await request(app).post(`/api/approvals/${reqId}/act`).set(bearer(a.token)).send({ decision: "Approved" });
    expect(s2.status).toBe(200);
    expect(s2.body.finalized).toBe(true);

    const offers = await OfferLetter.find({ companyId: a.companyId, candidateId: cand._id }).lean();
    expect(offers).toHaveLength(1);
    expect(offers[0].status).toBe("Draft");
    expect(offers[0].ctc).toBe(1800000);
    // Recruiter (requester) told it was generated.
    expect(await Notification.countDocuments({ companyId: a.companyId, userId: rec.id, type: "offer.generated" })).toBe(1);
  });

  it("HR sends back / rejects: no OfferLetter, recruiter told it was declined", async () => {
    const a = await register();
    const hr = await addUser(a.token, "HR");
    const rec = await addUser(a.token, "Recruiter");
    const cand = await seedCandidate(a.companyId);

    const raise = await request(app).post("/api/offers/requests").set(bearer(rec.token)).send(proposal(cand._id));
    const reject = await request(app).post(`/api/approvals/${raise.body.approvalRequestId}/act`).set(bearer(hr.token)).send({ decision: "Rejected", comment: "Lower the CTC" });
    expect(reject.body.finalized).toBe(true);
    expect(reject.body.request.status).toBe("Rejected");

    expect(await OfferLetter.countDocuments({ companyId: a.companyId })).toBe(0);
    expect(await Notification.countDocuments({ companyId: a.companyId, userId: rec.id, type: "offer.declined" })).toBe(1);
  });

  it("direct offer generation is Admin-only; HR and Recruiter are blocked", async () => {
    const a = await register();
    const hr = await addUser(a.token, "HR");
    const rec = await addUser(a.token, "Recruiter");
    const cand = await seedCandidate(a.companyId);

    expect((await request(app).post("/api/offers").set(bearer(hr.token)).send(proposal(cand._id))).status).toBe(403);
    expect((await request(app).post("/api/offers").set(bearer(rec.token)).send(proposal(cand._id))).status).toBe(403);
    const admin = await request(app).post("/api/offers").set(bearer(a.token)).send(proposal(cand._id));
    expect(admin.status).toBe(201);
  });

  it("Employee cannot raise an offer request", async () => {
    const a = await register();
    const emp = await addUser(a.token, "Employee");
    const cand = await seedCandidate(a.companyId);
    const res = await request(app).post("/api/offers/requests").set(bearer(emp.token)).send(proposal(cand._id));
    expect(res.status).toBe(403);
  });
});
