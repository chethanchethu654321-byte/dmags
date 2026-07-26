/* Job-create feature: optional client link + JD file extract/attach.
   Pins: client must be same-tenant (never cross-tenant), the JD extractor reads
   an uploaded file, and an attached JD file stores + downloads scoped to its job. */
const request = require("supertest");
const app = require("../src/app");
const { connectTestDb, clearTestDb, closeTestDb } = require("./helpers/testDb");

const bearer = (t) => ({ Authorization: `Bearer ${t}` });
let seq = 0;
const uniq = () => `${Date.now()}${seq++}`;

const register = async () => {
  const s = uniq();
  const res = await request(app)
    .post("/api/auth/register-company-admin")
    .send({ companyName: `Jobs Co ${s}`, adminName: "Admin", email: `admin${s}@x.com`, password: "Password123!" });
  expect(res.status).toBe(201);
  return { token: res.body.token, companyId: String(res.body.user.companyId) };
};

const createClient = async (token, name = "Acme Client") => {
  const res = await request(app).post("/api/staffing/clients").set(bearer(token)).send({ name });
  expect(res.status).toBe(201);
  return res.body._id || res.body.id;
};

describe("Job create: client link + JD file", () => {
  beforeAll(async () => {
    process.env.JWT_SECRET = "jobs-secret";
    await connectTestDb();
  });
  afterEach(async () => clearTestDb());
  afterAll(async () => closeTestDb());

  it("creates a job with an optional client from the same tenant", async () => {
    const a = await register();
    const clientId = await createClient(a.token);
    const res = await request(app)
      .post("/api/jobs")
      .set(bearer(a.token))
      .send({ title: "Engineer", description: "Build things", department: "Eng", clientId });
    expect(res.status).toBe(201);
    expect(String(res.body.clientId)).toBe(String(clientId));
  });

  it("creates a job with no client (client is optional)", async () => {
    const a = await register();
    const res = await request(app)
      .post("/api/jobs")
      .set(bearer(a.token))
      .send({ title: "Engineer", description: "Build things" });
    expect(res.status).toBe(201);
    expect(res.body.clientId).toBeUndefined();
  });

  it("rejects a job linked to another tenant's client (400, never cross-tenant)", async () => {
    const a = await register();
    const b = await register();
    const bClient = await createClient(b.token);
    const res = await request(app)
      .post("/api/jobs")
      .set(bearer(a.token))
      .send({ title: "Engineer", description: "Build things", clientId: bClient });
    expect(res.status).toBe(400);
  });

  it("extracts text from an uploaded JD file (to prefill the description)", async () => {
    const a = await register();
    const jd = "Senior Backend Engineer\nResponsibilities: build APIs.\nRequirements: Node.js, MongoDB.";
    const res = await request(app)
      .post("/api/jobs/jd-extract")
      .set(bearer(a.token))
      .attach("file", Buffer.from(jd, "utf8"), "jd.txt");
    expect(res.status).toBe(200);
    expect(res.body.text).toContain("Backend Engineer");
    expect(res.body.textChars).toBeGreaterThan(0);
  });

  it("stores a JD file attached to a job and downloads it back", async () => {
    const a = await register();
    const job = (await request(app).post("/api/jobs").set(bearer(a.token)).send({ title: "QA", description: "Test things" })).body;
    const jd = "QA Engineer JD — write and run tests.";

    const attach = await request(app)
      .post(`/api/jobs/${job._id}/jd-file`)
      .set(bearer(a.token))
      .attach("file", Buffer.from(jd, "utf8"), "qa-jd.txt");
    expect(attach.status).toBe(201);
    expect(attach.body.fileName).toBe("qa-jd.txt");

    const dl = await request(app).get(`/api/jobs/${job._id}/jd-file`).set(bearer(a.token));
    expect(dl.status).toBe(200);
    expect(dl.text).toContain("QA Engineer JD");
  });

  it("cannot attach a JD file to another tenant's job (404)", async () => {
    const a = await register();
    const b = await register();
    const bJob = (await request(app).post("/api/jobs").set(bearer(b.token)).send({ title: "Sec", description: "x" })).body;
    const res = await request(app)
      .post(`/api/jobs/${bJob._id}/jd-file`)
      .set(bearer(a.token))
      .attach("file", Buffer.from("hi there JD", "utf8"), "x.txt");
    expect(res.status).toBe(404);
  });
});
