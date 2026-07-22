const request = require("supertest");
const app = require("../src/app");
const User = require("../src/models/User");
const Employee = require("../src/models/Employee");
const Company = require("../src/models/Company");
const LeaveBalance = require("../src/models/LeaveBalance");
const Notification = require("../src/models/Notification");
const { accrueMonthlyLeave, sendTrialReminders } = require("../src/services/scheduledJobs");
const { connectTestDb, clearTestDb, closeTestDb } = require("./helpers/testDb");

const authHeader = (token) => ({ Authorization: `Bearer ${token}` });

const registerCompany = async (overrides = {}) => {
  const res = await request(app).post("/api/auth/register-company-admin").send({
    companyName: "Analytics Co",
    adminName: "Admin",
    email: "admin@analytics.com",
    password: "Password123!",
    ...overrides
  });
  expect(res.status).toBe(201);
  return res;
};

const seedEmployee = async (companyId, code, over = {}) => {
  const user = await User.create({
    companyId,
    name: `Emp ${code}`,
    email: `${code.toLowerCase()}@analytics.com`,
    password: "x".repeat(60),
    role: "Employee"
  });
  return Employee.create({ companyId, userId: user._id, employeeCode: code, joinDate: new Date("2026-01-05"), ...over });
};

describe("Phase 8: analytics, reports, notifications, jobs", () => {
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

  describe("reports", () => {
    it("returns a recruitment funnel (JSON and CSV)", async () => {
      const reg = await registerCompany();
      const token = reg.body.token;
      const job = await request(app).post("/api/jobs").set(authHeader(token)).send({ title: "Eng", description: "d", department: "Eng" });
      await request(app).post("/api/candidates").set(authHeader(token)).send({ jobId: job.body._id, fullName: "A", email: "a@x.com" });
      await request(app).post("/api/candidates").set(authHeader(token)).send({ jobId: job.body._id, fullName: "B", email: "b@x.com" });

      const json = await request(app).get("/api/reports/recruitment-funnel").set(authHeader(token));
      expect(json.status).toBe(200);
      expect(json.body.total).toBe(2);
      expect(json.body.rows.find((r) => r.stage === "Applied").count).toBe(2);

      const csv = await request(app).get("/api/reports/recruitment-funnel?format=csv").set(authHeader(token));
      expect(csv.headers["content-type"]).toContain("text/csv");
      expect(csv.text).toContain("Stage");
    });

    it("computes attrition and headcount reports", async () => {
      const reg = await registerCompany();
      const token = reg.body.token;
      const companyId = reg.body.user.companyId;
      const e1 = await seedEmployee(companyId, "E1", { department: "Eng" });
      await seedEmployee(companyId, "E2", { department: "Sales" });
      await request(app).post(`/api/employees/${e1._id}/offboard`).set(authHeader(token)).send({ exitType: "Resignation" });

      const attr = await request(app).get("/api/reports/attrition").set(authHeader(token));
      expect(attr.body.active).toBe(1);
      expect(attr.body.exited).toBe(1);
      expect(attr.body.attritionRate).toBe(50);

      const head = await request(app).get("/api/reports/headcount").set(authHeader(token));
      expect(head.body.total).toBe(1); // exited excluded
    });

    it("returns a metrics summary", async () => {
      const reg = await registerCompany();
      const res = await request(app).get("/api/reports/metrics").set(authHeader(reg.body.token));
      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty("avgTimeToHireDays");
      expect(res.body).toHaveProperty("offerAcceptanceRate");
      expect(res.body).toHaveProperty("attritionRate");
    });
  });

  describe("notifications", () => {
    it("notifies HR on a new leave request and the applicant on decision", async () => {
      const reg = await registerCompany();
      const token = reg.body.token; // admin
      const companyId = reg.body.user.companyId;
      const emp = await seedEmployee(companyId, "LV");

      const apply = await request(app)
        .post("/api/leaves")
        .set(authHeader(token))
        .send({ employeeId: emp._id, fromDate: "2026-08-03", toDate: "2026-08-05", reason: "Trip" });
      expect(apply.status).toBe(201);

      // Admin (HR-capable) received an in-app notification.
      const adminNotifs = await request(app).get("/api/notifications").set(authHeader(token));
      expect(adminNotifs.body.data.some((n) => n.type === "leave.requested")).toBe(true);
      expect(adminNotifs.body.unread).toBeGreaterThan(0);

      // Approve → the applicant's user gets a notification.
      await request(app).put(`/api/leaves/${apply.body._id}/status`).set(authHeader(token)).send({ status: "Approved" });
      const empNotif = await Notification.findOne({ companyId, userId: emp.userId, type: "leave.decided" }).lean();
      expect(empNotif).toBeTruthy();
    });

    it("marks notifications read", async () => {
      const reg = await registerCompany();
      const token = reg.body.token;
      await Notification.create({ companyId: reg.body.user.companyId, userId: reg.body.user.id, type: "test", title: "Hi" });

      let count = await request(app).get("/api/notifications/unread-count").set(authHeader(token));
      expect(count.body.unread).toBe(1);

      await request(app).post("/api/notifications/read-all").set(authHeader(token));
      count = await request(app).get("/api/notifications/unread-count").set(authHeader(token));
      expect(count.body.unread).toBe(0);
    });
  });

  describe("scheduled jobs", () => {
    it("accrues monthly leave idempotently", async () => {
      const reg = await registerCompany();
      const companyId = reg.body.user.companyId;
      const emp = await seedEmployee(companyId, "AC");

      const r1 = await accrueMonthlyLeave({ companyId, month: "2026-04", perMonth: 1.5 });
      expect(r1.accrued).toBe(1);
      let bal = await LeaveBalance.findOne({ companyId, employeeId: emp._id, leaveType: "Annual", year: 2026 }).lean();
      expect(bal.allocated).toBe(1.5);

      // Re-running the same month does not double-credit.
      const r2 = await accrueMonthlyLeave({ companyId, month: "2026-04", perMonth: 1.5 });
      expect(r2.accrued).toBe(0);
      bal = await LeaveBalance.findOne({ companyId, employeeId: emp._id, leaveType: "Annual", year: 2026 }).lean();
      expect(bal.allocated).toBe(1.5);

      // A new month accrues again.
      await accrueMonthlyLeave({ companyId, month: "2026-05", perMonth: 1.5 });
      bal = await LeaveBalance.findOne({ companyId, employeeId: emp._id, leaveType: "Annual", year: 2026 }).lean();
      expect(bal.allocated).toBe(3);
    });

    it("sends trial reminders to admins of trials ending soon, deduped", async () => {
      const reg = await registerCompany();
      const companyId = reg.body.user.companyId;
      // Trial ends in 3 days.
      await Company.findByIdAndUpdate(companyId, {
        $set: { subscriptionStatus: "trialing", trialEndsAt: new Date(Date.now() + 3 * 24 * 3600 * 1000) }
      });

      const r1 = await sendTrialReminders({ withinDays: 5 });
      expect(r1.notified).toBe(1);
      const n = await Notification.countDocuments({ companyId, type: "billing.trial_reminder" });
      expect(n).toBe(1);

      // Running again does not create a duplicate (unread already exists).
      const r2 = await sendTrialReminders({ withinDays: 5 });
      expect(r2.notified).toBe(0);
    });
  });
});
