const request = require("supertest");
const app = require("../src/app");
const { authenticator } = require("otplib");
const User = require("../src/models/User");
const { setSender, sign } = require("../src/services/webhookDispatch");
const { connectTestDb, clearTestDb, closeTestDb } = require("./helpers/testDb");

const authHeader = (token) => ({ Authorization: `Bearer ${token}` });

const registerCompany = async (overrides = {}) => {
  const res = await request(app).post("/api/auth/register-company-admin").send({
    companyName: "Integ Co",
    adminName: "Admin",
    email: "admin@integ.com",
    password: "Password123!",
    ...overrides
  });
  expect(res.status).toBe(201);
  return res;
};

describe("Phase 9: integrations & platform", () => {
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

  describe("MFA / 2FA", () => {
    it("enrolls, enables, then requires a TOTP code at login", async () => {
      const reg = await registerCompany();
      const token = reg.body.token;

      const setup = await request(app).post("/api/auth/mfa/setup").set(authHeader(token));
      expect(setup.status).toBe(200);
      expect(setup.body.secret).toBeDefined();
      expect(setup.body.otpauthUri).toMatch(/^otpauth:\/\/totp\//);

      const secret = setup.body.secret;
      const enable = await request(app)
        .post("/api/auth/mfa/enable")
        .set(authHeader(token))
        .send({ code: authenticator.generate(secret) });
      expect(enable.status).toBe(200);
      expect(enable.body.enabled).toBe(true);
      expect(enable.body.backupCodes).toHaveLength(10);

      // Login now returns a challenge, not a session.
      const login = await request(app).post("/api/auth/login").send({ email: "admin@integ.com", password: "Password123!" });
      expect(login.status).toBe(200);
      expect(login.body.mfaRequired).toBe(true);
      expect(login.body.token).toBeUndefined();
      expect(login.body.challenge).toBeDefined();

      // Wrong code rejected.
      const bad = await request(app)
        .post("/api/auth/mfa/verify")
        .send({ challenge: login.body.challenge, code: "000000" });
      expect(bad.status).toBe(400);

      // Correct code issues a real session.
      const ok = await request(app)
        .post("/api/auth/mfa/verify")
        .send({ challenge: login.body.challenge, code: authenticator.generate(secret) });
      expect(ok.status).toBe(200);
      expect(ok.body.token).toBeDefined();
      expect(ok.body.user.mfaEnabled).toBe(true);
    });

    it("accepts a single-use backup code at login", async () => {
      const reg = await registerCompany();
      const token = reg.body.token;
      const setup = await request(app).post("/api/auth/mfa/setup").set(authHeader(token));
      const enable = await request(app)
        .post("/api/auth/mfa/enable")
        .set(authHeader(token))
        .send({ code: authenticator.generate(setup.body.secret) });
      const backup = enable.body.backupCodes[0];

      const login = await request(app).post("/api/auth/login").send({ email: "admin@integ.com", password: "Password123!" });
      const first = await request(app).post("/api/auth/mfa/verify").send({ challenge: login.body.challenge, code: backup });
      expect(first.status).toBe(200);

      // The same backup code cannot be reused.
      const login2 = await request(app).post("/api/auth/login").send({ email: "admin@integ.com", password: "Password123!" });
      const reuse = await request(app).post("/api/auth/mfa/verify").send({ challenge: login2.body.challenge, code: backup });
      expect(reuse.status).toBe(400);
    });
  });

  describe("API keys + public API", () => {
    it("creates a key, uses it on the v1 API, and revokes it", async () => {
      const reg = await registerCompany();
      const token = reg.body.token;

      const created = await request(app)
        .post("/api/developer/keys")
        .set(authHeader(token))
        .send({ name: "CI key", scope: "read" });
      expect(created.status).toBe(201);
      const apiKey = created.body.apiKey;
      expect(apiKey).toMatch(/^tos_/);

      const ok = await request(app).get("/api/v1/employees").set({ "x-api-key": apiKey });
      expect(ok.status).toBe(200);
      expect(Array.isArray(ok.body.data)).toBe(true);

      const noKey = await request(app).get("/api/v1/employees");
      expect(noKey.status).toBe(401);

      await request(app).delete(`/api/developer/keys/${created.body.id}`).set(authHeader(token));
      const revoked = await request(app).get("/api/v1/employees").set({ "x-api-key": apiKey });
      expect(revoked.status).toBe(401);
    });
  });

  describe("outbound webhooks", () => {
    it("delivers an HMAC-signed event to a registered endpoint", async () => {
      const reg = await registerCompany();
      const token = reg.body.token;

      const hook = await request(app)
        .post("/api/developer/webhooks")
        .set(authHeader(token))
        .send({ url: "https://example.test/hook", events: ["candidate.created"] });
      expect(hook.status).toBe(201);
      const secret = hook.body.secret;

      // Capture deliveries instead of making real HTTP calls.
      const deliveries = [];
      setSender(async (url, options) => {
        deliveries.push({ url, options });
        return { status: 200 };
      });

      const job = await request(app).post("/api/jobs").set(authHeader(token)).send({ title: "E", description: "d", department: "Eng" });
      await request(app)
        .post("/api/candidates")
        .set(authHeader(token))
        .send({ jobId: job.body._id, fullName: "Hooked", email: "hooked@x.com" });

      // Give the fire-and-forget dispatch a tick.
      await new Promise((r) => setTimeout(r, 50));
      expect(deliveries.length).toBe(1);
      const d = deliveries[0];
      expect(d.url).toBe("https://example.test/hook");
      const expectedSig = sign(secret, d.options.body);
      expect(d.options.headers["X-TalentOS-Signature"]).toBe(expectedSig);
      expect(JSON.parse(d.options.body).event).toBe("candidate.created");

      setSender(async () => ({ status: 200 })); // reset
    });
  });

  describe("SCIM 2.0", () => {
    it("provisions and deprovisions a user via a read_write API key", async () => {
      const reg = await registerCompany();
      const token = reg.body.token;
      const key = await request(app)
        .post("/api/developer/keys")
        .set(authHeader(token))
        .send({ name: "SCIM", scope: "read_write" });
      const bearer = key.body.apiKey;

      const create = await request(app)
        .post("/scim/v2/Users")
        .set({ Authorization: `Bearer ${bearer}` })
        .send({ userName: "scim.user@integ.com", name: { givenName: "Scim", familyName: "User" }, active: true });
      expect(create.status).toBe(201);
      expect(create.body.userName).toBe("scim.user@integ.com");
      const scimId = create.body.id;

      const list = await request(app)
        .get('/scim/v2/Users?filter=userName eq "scim.user@integ.com"')
        .set({ Authorization: `Bearer ${bearer}` });
      expect(list.body.totalResults).toBe(1);

      // Deactivate (deprovision) via PATCH active:false.
      const patch = await request(app)
        .patch(`/scim/v2/Users/${scimId}`)
        .set({ Authorization: `Bearer ${bearer}` })
        .send({ Operations: [{ op: "replace", value: { active: false } }] });
      expect(patch.status).toBe(200);
      expect(patch.body.active).toBe(false);

      const user = await User.findById(scimId).lean();
      expect(user.disabledAt).toBeTruthy();
    });

    it("rejects SCIM writes from a read-only key", async () => {
      const reg = await registerCompany();
      const key = await request(app)
        .post("/api/developer/keys")
        .set(authHeader(reg.body.token))
        .send({ name: "RO", scope: "read" });
      const res = await request(app)
        .post("/scim/v2/Users")
        .set({ Authorization: `Bearer ${key.body.apiKey}` })
        .send({ userName: "nope@integ.com" });
      expect(res.status).toBe(403);
    });
  });
});
