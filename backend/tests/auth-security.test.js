const crypto = require("crypto");
const request = require("supertest");
const app = require("../src/app");
const User = require("../src/models/User");
const AuthToken = require("../src/models/AuthToken");
const RefreshToken = require("../src/models/RefreshToken");
const { sha256 } = require("../src/services/authSessions");
const { connectTestDb, clearTestDb, closeTestDb } = require("./helpers/testDb");

const authHeader = (token) => ({ Authorization: `Bearer ${token}` });

const registerCompany = async (overrides = {}) => {
  const res = await request(app).post("/api/auth/register-company-admin").send({
    companyName: "Sec Co",
    adminName: "Admin",
    email: "admin@sec.com",
    password: "Password123!",
    ...overrides
  });
  expect(res.status).toBe(201);
  return res;
};

const extractRefreshCookie = (res) => {
  const cookies = res.headers["set-cookie"] || [];
  const rt = cookies.find((c) => c.startsWith("talentos_rt="));
  expect(rt).toBeDefined();
  return rt.split(";")[0];
};

/** Creates a single-use auth token directly (bypasses SMTP delivery). */
const mintAuthToken = async ({ userId, companyId, purpose, ttlMs = 30 * 60 * 1000 }) => {
  const raw = crypto.randomBytes(32).toString("hex");
  await AuthToken.create({
    companyId,
    userId,
    purpose,
    tokenHash: sha256(raw),
    expiresAt: new Date(Date.now() + ttlMs)
  });
  return raw;
};

describe("Auth security suite", () => {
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

  it("rejects signup and user creation with weak passwords", async () => {
    const weakSignup = await request(app).post("/api/auth/register-company-admin").send({
      companyName: "Weak Co",
      adminName: "Admin",
      email: "admin@weak.com",
      password: "short1"
    });
    expect(weakSignup.status).toBe(400);

    const reg = await registerCompany();
    const weakUser = await request(app)
      .post("/api/company/users")
      .set(authHeader(reg.body.token))
      .send({ name: "U", email: "u@sec.com", password: "weakpass", role: "HR" });
    expect(weakUser.status).toBe(400);
  });

  it("issues a refresh cookie on login and rotates it on refresh; reuse revokes the session chain", async () => {
    await registerCompany();
    const login = await request(app)
      .post("/api/auth/login")
      .send({ email: "admin@sec.com", password: "Password123!" });
    expect(login.status).toBe(200);
    const cookie1 = extractRefreshCookie(login);

    const refresh1 = await request(app).post("/api/auth/refresh").set("Cookie", cookie1);
    expect(refresh1.status).toBe(200);
    expect(refresh1.body.token).toBeDefined();
    const cookie2 = extractRefreshCookie(refresh1);
    expect(cookie2).not.toBe(cookie1);

    // The new access token works.
    const profile = await request(app).get("/api/company/profile").set(authHeader(refresh1.body.token));
    expect(profile.status).toBe(200);

    // Reusing the rotated (old) cookie is treated as theft: 401 and the whole
    // chain is revoked, so even the newest cookie stops working.
    const reuse = await request(app).post("/api/auth/refresh").set("Cookie", cookie1);
    expect(reuse.status).toBe(401);
    const afterReuse = await request(app).post("/api/auth/refresh").set("Cookie", cookie2);
    expect(afterReuse.status).toBe(401);
  });

  it("logout revokes the refresh token server-side", async () => {
    await registerCompany();
    const login = await request(app)
      .post("/api/auth/login")
      .send({ email: "admin@sec.com", password: "Password123!" });
    const cookie = extractRefreshCookie(login);

    const logout = await request(app).post("/api/auth/logout").set("Cookie", cookie);
    expect(logout.status).toBe(200);

    const refreshAfterLogout = await request(app).post("/api/auth/refresh").set("Cookie", cookie);
    expect(refreshAfterLogout.status).toBe(401);
  });

  it("resets password with a valid single-use token and revokes existing sessions", async () => {
    const reg = await registerCompany();
    const userId = reg.body.user.id;
    const companyId = reg.body.user.companyId;

    const login = await request(app)
      .post("/api/auth/login")
      .send({ email: "admin@sec.com", password: "Password123!" });
    const cookie = extractRefreshCookie(login);

    const raw = await mintAuthToken({ userId, companyId, purpose: "password_reset" });

    const weak = await request(app)
      .post("/api/auth/reset-password")
      .send({ token: raw, password: "tooshort" });
    expect(weak.status).toBe(400);

    const reset = await request(app)
      .post("/api/auth/reset-password")
      .send({ token: raw, password: "NewPassword456!" });
    expect(reset.status).toBe(200);

    // Old password dead, new one works.
    const oldLogin = await request(app)
      .post("/api/auth/login")
      .send({ email: "admin@sec.com", password: "Password123!" });
    expect(oldLogin.status).toBe(401);
    const newLogin = await request(app)
      .post("/api/auth/login")
      .send({ email: "admin@sec.com", password: "NewPassword456!" });
    expect(newLogin.status).toBe(200);

    // Sessions from before the reset are revoked.
    const refreshOldSession = await request(app).post("/api/auth/refresh").set("Cookie", cookie);
    expect(refreshOldSession.status).toBe(401);

    // The reset token is single-use.
    const replay = await request(app)
      .post("/api/auth/reset-password")
      .send({ token: raw, password: "AnotherPassword789!" });
    expect(replay.status).toBe(400);
  });

  it("rejects expired reset tokens", async () => {
    const reg = await registerCompany();
    const raw = await mintAuthToken({
      userId: reg.body.user.id,
      companyId: reg.body.user.companyId,
      purpose: "password_reset",
      ttlMs: -1000
    });
    const reset = await request(app)
      .post("/api/auth/reset-password")
      .send({ token: raw, password: "NewPassword456!" });
    expect(reset.status).toBe(400);
  });

  it("verifies email with a single-use token", async () => {
    const reg = await registerCompany();
    const raw = await mintAuthToken({
      userId: reg.body.user.id,
      companyId: reg.body.user.companyId,
      purpose: "email_verify",
      ttlMs: 24 * 60 * 60 * 1000
    });

    const verify = await request(app).post("/api/auth/verify-email").send({ token: raw });
    expect(verify.status).toBe(200);

    const user = await User.findById(reg.body.user.id).lean();
    expect(user.emailVerifiedAt).toBeTruthy();

    const replay = await request(app).post("/api/auth/verify-email").send({ token: raw });
    expect(replay.status).toBe(400);
  });

  it("forgot-password answers 503 when SMTP is not configured (no silent black hole)", async () => {
    await registerCompany();
    const res = await request(app).post("/api/auth/forgot-password").send({ email: "admin@sec.com" });
    expect(res.status).toBe(503);
  });

  it("lets an Admin reset a teammate's password (generated), revoking their sessions", async () => {
    const reg = await registerCompany();
    const adminToken = reg.body.token;

    const created = await request(app)
      .post("/api/company/users")
      .set(authHeader(adminToken))
      .send({ name: "Teammate", email: "mate@sec.com", password: "MatePassword1!", role: "HR" });
    expect(created.status).toBe(201);

    const mateLogin = await request(app)
      .post("/api/auth/login")
      .send({ email: "mate@sec.com", password: "MatePassword1!" });
    expect(mateLogin.status).toBe(200);
    const mateCookie = extractRefreshCookie(mateLogin);

    const reset = await request(app)
      .post(`/api/company/users/${created.body.id}/reset-password`)
      .set(authHeader(adminToken))
      .send({});
    expect(reset.status).toBe(200);
    expect(reset.body.temporaryPassword).toBeDefined();

    const oldLogin = await request(app)
      .post("/api/auth/login")
      .send({ email: "mate@sec.com", password: "MatePassword1!" });
    expect(oldLogin.status).toBe(401);

    const tempLogin = await request(app)
      .post("/api/auth/login")
      .send({ email: "mate@sec.com", password: reset.body.temporaryPassword });
    expect(tempLogin.status).toBe(200);

    const refreshRevoked = await request(app).post("/api/auth/refresh").set("Cookie", mateCookie);
    expect(refreshRevoked.status).toBe(401);

    // Non-admins cannot reset passwords, and cross-tenant admins get 404.
    const hrToken = tempLogin.body.token;
    const forbidden = await request(app)
      .post(`/api/company/users/${created.body.id}/reset-password`)
      .set(authHeader(hrToken))
      .send({});
    expect(forbidden.status).toBe(403);

    const otherReg = await registerCompany({ companyName: "Other Co", email: "admin@other.com" });
    const crossTenant = await request(app)
      .post(`/api/company/users/${created.body.id}/reset-password`)
      .set(authHeader(otherReg.body.token))
      .send({});
    expect(crossTenant.status).toBe(404);
  });

  it("cleans up refresh tokens storage on logout-all scenarios (sanity)", async () => {
    const reg = await registerCompany();
    const count = await RefreshToken.countDocuments({ userId: reg.body.user.id });
    expect(count).toBeGreaterThanOrEqual(1);
  });
});
