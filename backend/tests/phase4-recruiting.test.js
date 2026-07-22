const request = require("supertest");
const app = require("../src/app");
const { connectTestDb, clearTestDb, closeTestDb } = require("./helpers/testDb");

const authHeader = (token) => ({ Authorization: `Bearer ${token}` });

const registerCompany = async (overrides = {}) => {
  const res = await request(app).post("/api/auth/register-company-admin").send({
    companyName: "Recruit Co",
    adminName: "Admin",
    email: "admin@recruit.com",
    password: "Password123!",
    ...overrides
  });
  expect(res.status).toBe(201);
  return res;
};

const createJob = async (token, title = "Engineer") => {
  const res = await request(app)
    .post("/api/jobs")
    .set(authHeader(token))
    .send({ title, description: "Build things", department: "Eng" });
  expect(res.status).toBe(201);
  return res.body;
};

const createCandidate = async (token, jobId, over = {}) => {
  const res = await request(app)
    .post("/api/candidates")
    .set(authHeader(token))
    .send({ jobId, fullName: "Cand", email: "cand@x.com", phone: "9990001111", ...over });
  expect(res.status).toBe(201);
  return res.body;
};

describe("Phase 4: recruiting experience", () => {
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

  describe("bulk resume parsing (Observation B)", () => {
    it("parses multiple resume files into drafts without writing candidates", async () => {
      const reg = await registerCompany();
      const resumeA = "Asha Rao\nasha.rao@example.com\n+91 90000 11111\nSkills: node react";
      const resumeB = "Bala Singh\nbala.singh@example.com\nSkills: python django";

      const res = await request(app)
        .post("/api/candidates/parse-resumes")
        .set(authHeader(reg.body.token))
        .attach("files", Buffer.from(resumeA, "utf8"), { filename: "a.txt", contentType: "text/plain" })
        .attach("files", Buffer.from(resumeB, "utf8"), { filename: "b.txt", contentType: "text/plain" });

      expect(res.status).toBe(200);
      expect(res.body.total).toBe(2);
      expect(res.body.parsed).toBe(2);
      expect(res.body.drafts[0].draft.email).toBe("asha.rao@example.com");
      expect(res.body.drafts[1].draft.email).toBe("bala.singh@example.com");

      // No candidates persisted by the parse step.
      const list = await request(app).get("/api/candidates?limit=100").set(authHeader(reg.body.token));
      expect(list.body.data).toHaveLength(0);
    });

    it("reports a per-file error for a spoofed file without failing the batch", async () => {
      const reg = await registerCompany();
      const res = await request(app)
        .post("/api/candidates/parse-resumes")
        .set(authHeader(reg.body.token))
        .attach("files", Buffer.from("Valid Person\nvalid@x.com", "utf8"), { filename: "ok.txt", contentType: "text/plain" })
        .attach("files", Buffer.from("not a pdf"), { filename: "bad.pdf", contentType: "application/pdf" });
      expect(res.status).toBe(200);
      expect(res.body.total).toBe(2);
      expect(res.body.parsed).toBe(1);
      expect(res.body.drafts.find((d) => d.fileName === "bad.pdf").error).toBeDefined();
    });
  });

  describe("offer → hire workflow integrity (TOS-004)", () => {
    const makeOffer = async (token, candidateId) => {
      const res = await request(app)
        .post("/api/offers")
        .set(authHeader(token))
        .send({ candidateId, offeredRole: "Engineer", ctc: 100000, joiningDate: "2026-09-01", content: "Body" });
      expect(res.status).toBe(201);
      return res.body;
    };

    it("advances the candidate to the Offer stage when an offer is accepted", async () => {
      const reg = await registerCompany();
      const job = await createJob(reg.body.token);
      const cand = await createCandidate(reg.body.token, job._id);
      const offer = await makeOffer(reg.body.token, cand._id);

      await request(app)
        .put(`/api/offers/${offer._id}/status`)
        .set(authHeader(reg.body.token))
        .send({ status: "Sent" });
      await request(app)
        .put(`/api/offers/${offer._id}/status`)
        .set(authHeader(reg.body.token))
        .send({ status: "Accepted" });

      const board = await request(app).get(`/api/pipeline?jobId=${job._id}`).set(authHeader(reg.body.token));
      const offerStage = board.body.find((s) => s.stage === "Offer");
      expect(offerStage.items.some((c) => String(c._id) === String(cand._id))).toBe(true);
    });

    it("blocks conversion when the candidate's most recent offer was declined", async () => {
      const reg = await registerCompany();
      const job = await createJob(reg.body.token);
      const cand = await createCandidate(reg.body.token, job._id);
      const offer = await makeOffer(reg.body.token, cand._id);

      await request(app)
        .put(`/api/offers/${offer._id}/status`)
        .set(authHeader(reg.body.token))
        .send({ status: "Sent" });
      await request(app)
        .put(`/api/offers/${offer._id}/status`)
        .set(authHeader(reg.body.token))
        .send({ status: "Declined" });

      const convert = await request(app)
        .post("/api/employees/convert")
        .set(authHeader(reg.body.token))
        .send({ candidateId: cand._id, employeeCode: "EMP-D1", joinDate: "2026-09-01", password: "Password123!" });
      expect(convert.status).toBe(409);
      expect(convert.body.message).toMatch(/declined/i);
    });

    it("rejects creating an offer for a rejected candidate", async () => {
      const reg = await registerCompany();
      const job = await createJob(reg.body.token);
      const cand = await createCandidate(reg.body.token, job._id);
      await request(app)
        .post("/api/pipeline/move")
        .set(authHeader(reg.body.token))
        .send({ candidateId: cand._id, toStage: "Rejected" });

      const res = await request(app)
        .post("/api/offers")
        .set(authHeader(reg.body.token))
        .send({ candidateId: cand._id, offeredRole: "Eng", ctc: 1, joiningDate: "2026-09-01", content: "x" });
      expect(res.status).toBe(409);
    });
  });

  describe("interview interviewer validation (TOS-006)", () => {
    it("rejects an interviewer id that is not a tenant user", async () => {
      const reg = await registerCompany();
      const job = await createJob(reg.body.token);
      const cand = await createCandidate(reg.body.token, job._id);
      const res = await request(app)
        .post("/api/interviews")
        .set(authHeader(reg.body.token))
        .send({
          candidateId: cand._id,
          jobId: job._id,
          interviewerId: "0123456789abcdef01234567",
          scheduledAt: "2026-09-01T10:00:00.000Z"
        });
      expect(res.status).toBe(404);
      expect(res.body.message).toMatch(/interviewer/i);
    });
  });

  describe("job lifecycle guard (TOS-026)", () => {
    it("blocks deleting a job that has candidates unless forced", async () => {
      const reg = await registerCompany();
      const job = await createJob(reg.body.token);
      await createCandidate(reg.body.token, job._id);

      const blocked = await request(app).delete(`/api/jobs/${job._id}`).set(authHeader(reg.body.token));
      expect(blocked.status).toBe(409);
      expect(blocked.body.code).toBe("JOB_HAS_REFERENCES");

      const forced = await request(app).delete(`/api/jobs/${job._id}?force=true`).set(authHeader(reg.body.token));
      expect(forced.status).toBe(200);
    });
  });

  describe("candidate profile aggregate", () => {
    it("returns the candidate with timeline, interviews, and offers", async () => {
      const reg = await registerCompany();
      const job = await createJob(reg.body.token);
      const cand = await createCandidate(reg.body.token, job._id);

      // A stage move creates a timeline entry.
      await request(app)
        .post("/api/pipeline/move")
        .set(authHeader(reg.body.token))
        .send({ candidateId: cand._id, toStage: "Screening", note: "phone screen ok" });
      // An offer.
      await request(app)
        .post("/api/offers")
        .set(authHeader(reg.body.token))
        .send({ candidateId: cand._id, offeredRole: "Engineer", ctc: 100000, joiningDate: "2026-09-01", content: "x" });

      const res = await request(app).get(`/api/candidates/${cand._id}`).set(authHeader(reg.body.token));
      expect(res.status).toBe(200);
      expect(res.body.candidate.fullName).toBe("Cand");
      expect(res.body.candidate.jobId.title).toBeDefined();
      expect(res.body.timeline.length).toBe(1);
      expect(res.body.timeline[0].toStage).toBe("Screening");
      expect(res.body.offers.length).toBe(1);
      expect(Array.isArray(res.body.interviews)).toBe(true);
    });

    it("404s for a candidate in another tenant", async () => {
      const regA = await registerCompany();
      const job = await createJob(regA.body.token);
      const cand = await createCandidate(regA.body.token, job._id);
      const regB = await registerCompany({ companyName: "Other", email: "admin@otherp.com" });

      const res = await request(app).get(`/api/candidates/${cand._id}`).set(authHeader(regB.body.token));
      expect(res.status).toBe(404);
    });
  });

  describe("unified search (TOS-015)", () => {
    it("finds candidates and jobs across the tenant, scoped to the tenant", async () => {
      const reg = await registerCompany();
      const job = await createJob(reg.body.token, "Senior Platform Engineer");
      await createCandidate(reg.body.token, job._id, { fullName: "Priya Nair", email: "priya@x.com" });

      const res = await request(app).get("/api/search?q=priya").set(authHeader(reg.body.token));
      expect(res.status).toBe(200);
      expect(res.body.results.some((r) => r.type === "candidate" && /Priya/.test(r.label))).toBe(true);

      const jobSearch = await request(app).get("/api/search?q=platform").set(authHeader(reg.body.token));
      expect(jobSearch.body.results.some((r) => r.type === "job")).toBe(true);

      // Another tenant cannot see the first tenant's records.
      const regB = await registerCompany({ companyName: "Other", email: "admin@other4.com" });
      const isolated = await request(app).get("/api/search?q=priya").set(authHeader(regB.body.token));
      expect(isolated.body.results).toHaveLength(0);
    });

    it("returns empty for very short queries", async () => {
      const reg = await registerCompany();
      const res = await request(app).get("/api/search?q=a").set(authHeader(reg.body.token));
      expect(res.status).toBe(200);
      expect(res.body.results).toHaveLength(0);
    });
  });
});
