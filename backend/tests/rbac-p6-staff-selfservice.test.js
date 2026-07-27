/* RBAC P6 — staff self-service. Creating an HR Manager / Recruiter login also
   provisions a linked Employee profile so leave/attendance/payslip self-service
   works for them. */
const request = require("supertest");
const app = require("../src/app");
const Employee = require("../src/models/Employee");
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
  const c = await request(app).post("/api/company/users").set(bearer(adminToken)).send({ name: `${role}${s}`, email: `u${s}@x.com`, password: "Password123!", role });
  expect(c.status).toBe(201);
  return String(c.body.id || c.body._id);
};

describe("RBAC P6 — staff self-service employee profiles", () => {
  beforeAll(async () => {
    process.env.JWT_SECRET = "p6-secret";
    await connectTestDb();
  });
  afterEach(async () => clearTestDb());
  afterAll(async () => closeTestDb());

  it("creating an HR Manager login provisions a linked Employee profile", async () => {
    const a = await register();
    const hrId = await addUser(a.token, "HR");
    const emp = await Employee.findOne({ userId: hrId, companyId: a.companyId }).lean();
    expect(emp).toBeTruthy();
    expect(emp.designation).toBe("HR");
    expect(emp.employeeCode).toMatch(/^EMP-/);
  });

  it("creating a Recruiter login provisions a linked Employee profile", async () => {
    const a = await register();
    const recId = await addUser(a.token, "Recruiter");
    const emp = await Employee.findOne({ userId: recId, companyId: a.companyId }).lean();
    expect(emp).toBeTruthy();
  });

  it("does not auto-provision for an Employee-role login (onboarded via /api/employees instead)", async () => {
    const a = await register();
    const empId = await addUser(a.token, "Employee");
    const emp = await Employee.findOne({ userId: empId }).lean();
    expect(emp).toBeNull();
  });

  it("is idempotent — one profile per staff user", async () => {
    const a = await register();
    const recId = await addUser(a.token, "Recruiter");
    const count = await Employee.countDocuments({ userId: recId });
    expect(count).toBe(1);
  });
});
