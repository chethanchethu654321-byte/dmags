/* Reachability — Groups B, C and the genuine D gaps, plus the two customer-facing
   gaps the method-aware audit surfaced (employee leave request, statutory policy
   edit). Each test drives the browser only. */
const { test, expect } = require("@playwright/test");

const API = "http://localhost:5000/api";
const stamp = () => `${Date.now()}${Math.floor(Math.random() * 100000)}`;
const PW = "Password123abc";

async function admin(request, seed = {}) {
  const email = `bcd+${stamp()}@example.test`;
  const reg = await request.post(`${API}/auth/register-company-admin`, {
    data: { companyName: `BCD Co ${stamp()}`, adminName: "BCD Admin", email, password: PW }
  });
  expect(reg.ok(), `signup -> ${reg.status()}`).toBeTruthy();
  const token = (await reg.json()).token;
  const H = { Authorization: `Bearer ${token}` };
  const out = { email, token, H, employees: [] };
  const mkEmp = async (name) => {
    const r = await request.post(`${API}/employees`, {
      headers: H,
      data: { fullName: name, email: `e+${stamp()}@example.test`, employeeCode: `E${stamp()}`.slice(0, 18), joinDate: "2024-01-01", salary: 700000, designation: "Engineer", department: "Eng" }
    });
    return (await r.json())._id;
  };
  if (seed.employees) for (let i = 0; i < seed.employees; i++) out.employees.push(await mkEmp(`Emp ${i + 1} ${stamp()}`));
  return out;
}
const login = async (page, email) => {
  await page.goto("/login");
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill(PW);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL(/\/(onboarding|dashboard)/, { timeout: 30000 });
};

test.describe("Groups B/C/D reachability", () => {
  test("landing page shows public plans (GET /billing/plans)", async ({ page }) => {
    const calls = [];
    page.on("response", (r) => { if (/billing\/plans/.test(r.url())) calls.push(r.status()); });
    await page.goto("/", { waitUntil: "networkidle" });
    await page.waitForTimeout(1200);
    expect(calls, "public plans endpoint not called").toContain(200);
    await expect(page.getByRole("heading", { name: /^plans$/i })).toBeVisible();
  });

  test("reports page shows and exports the offers report (GET /reports/offers)", async ({ page, request }) => {
    const { email } = await admin(request);
    await login(page, email);
    const calls = [];
    page.on("response", (r) => { if (/reports\/offers/.test(r.url())) calls.push(r.status()); });
    await page.goto("/dashboard/reports", { waitUntil: "networkidle" });
    await page.waitForTimeout(1200);
    await expect(page.getByRole("heading", { name: /^offers$/i })).toBeVisible();
    expect(calls, "offers report not fetched").toContain(200);

    const [dl] = await Promise.all([
      page.waitForEvent("download", { timeout: 20000 }),
      page.locator('button', { hasText: "Export CSV" }).last().click()
    ]);
    expect(dl.suggestedFilename()).toMatch(/offers\.csv/);
  });

  test("org chart: assign a manager and view direct reports", async ({ page, request }) => {
    const { email } = await admin(request, { employees: 2 });
    await login(page, email);
    await page.goto("/dashboard/people", { waitUntil: "networkidle" });
    await page.waitForTimeout(1000);

    // attach listeners BEFORE opening the employee — the direct-reports GET fires
    // as part of opening, so a listener added afterwards would miss it.
    const patchCalls = [];
    page.on("response", (r) => { if (/\/employees\/[^/]+\/manager/.test(r.url())) patchCalls.push(r.status()); });
    const reportCalls = [];
    page.on("response", (r) => { if (/\/employees\/[^/]+\/reports/.test(r.url())) reportCalls.push(r.status()); });

    // the "Select an employee" list renders each employee as a button "Name · CODE"
    await page.getByRole("button", { name: /· E/ }).first().click();
    await page.waitForTimeout(1200);

    const managerSelect = page.getByLabel("Reports to");
    await expect(managerSelect).toBeVisible();
    await managerSelect.selectOption({ index: 1 });
    await page.getByRole("button", { name: /save manager/i }).click();
    await page.waitForTimeout(2000);
    expect(patchCalls, "manager PATCH not fired").toContain(200);
    expect(reportCalls.length, "direct-reports GET not fired").toBeGreaterThan(0);
  });

  test("HR: bulk-mark attendance and view an employee's history", async ({ page, request }) => {
    const { email } = await admin(request, { employees: 2 });
    await login(page, email);
    await page.goto("/dashboard/hr", { waitUntil: "networkidle" });
    await page.waitForTimeout(1200);

    // set a status for the first employee in the mark grid
    const statusSelect = page.locator('select[aria-label^="Attendance status for"]').first();
    await expect(statusSelect).toBeVisible();
    await statusSelect.selectOption("Present");
    const bulkCalls = [];
    page.on("response", (r) => { if (/\/attendance\/bulk/.test(r.url())) bulkCalls.push(r.status()); });
    await page.getByRole("button", { name: /save attendance/i }).click();
    await page.waitForTimeout(2000);
    expect(bulkCalls.some((s) => s < 400), `bulk attendance statuses: ${bulkCalls}`).toBeTruthy();

    // view history for that employee
    const histCalls = [];
    page.on("response", (r) => { if (/\/attendance\/[^/]+$/.test(r.url()) && !/bulk/.test(r.url())) histCalls.push(r.status()); });
    await page.getByLabel("Employee attendance history").selectOption({ index: 1 });
    await page.waitForTimeout(1500);
    expect(histCalls, "attendance history not fetched").toContain(200);
  });

  test("Admin performance: create a cycle, submit a rating, create an OKR", async ({ page, request }) => {
    const { email } = await admin(request, { employees: 1 });
    await login(page, email);
    await page.goto("/dashboard/admin", { waitUntil: "networkidle" });
    await page.waitForTimeout(1200);

    // create cycle
    await page.getByLabel("Cycle name").fill(`FY Review ${stamp()}`);
    await page.getByLabel("Cycle start date").fill("2026-01-01");
    await page.getByLabel("Cycle end date").fill("2026-06-30");
    const cycleCalls = [];
    page.on("response", (r) => { if (r.request().method() === "POST" && /performance\/cycles/.test(r.url())) cycleCalls.push(r.status()); });
    await page.getByRole("button", { name: /create cycle/i }).click();
    await page.waitForTimeout(2500);
    expect(cycleCalls, "cycle create not fired").toContain(201);

    // submit rating
    await page.getByLabel("Rating employee").selectOption({ index: 1 });
    await page.getByLabel("Rating score (0-10)").fill("8");
    const ratingCalls = [];
    page.on("response", (r) => { if (r.request().method() === "POST" && /performance\/ratings/.test(r.url())) ratingCalls.push(r.status()); });
    await page.getByRole("button", { name: /submit rating/i }).click();
    await page.waitForTimeout(2500);
    expect(ratingCalls.some((s) => s < 400), `rating statuses: ${ratingCalls}`).toBeTruthy();

    // create OKR
    await page.getByLabel("OKR employee").selectOption({ index: 1 });
    await page.getByLabel("OKR title").fill("Ship the reporting module");
    await page.getByLabel("OKR quarter").fill("Q1 FY26");
    const okrCalls = [];
    page.on("response", (r) => { if (r.request().method() === "POST" && /performance\/okrs/.test(r.url())) okrCalls.push(r.status()); });
    await page.getByRole("button", { name: /create okr/i }).click();
    await page.waitForTimeout(2500);
    expect(okrCalls.some((s) => s < 400), `okr statuses: ${okrCalls}`).toBeTruthy();
  });

  test("Approvals page shows the full request history (GET /approvals)", async ({ page, request }) => {
    const { email } = await admin(request);
    await login(page, email);
    const calls = [];
    page.on("response", (r) => { if (/\/approvals(\?|$)/.test(r.url())) calls.push(r.status()); });
    await page.goto("/dashboard/approvals", { waitUntil: "networkidle" });
    await page.waitForTimeout(1500);
    await expect(page.getByRole("heading", { name: /all approval requests/i })).toBeVisible();
    expect(calls, "approvals history not fetched").toContain(200);
  });

  test("Employee can request leave through the UI (POST /leaves)", async ({ page, request }) => {
    const a = await admin(request);
    // POST /employees creates a linked Employee-role user and returns its one-time
    // password; log in as that employee so the self-service page finds their record.
    const empEmail = `leaver+${stamp()}@example.test`;
    const emp = await request.post(`${API}/employees`, {
      headers: a.H,
      data: { fullName: "Leaver One", email: empEmail, employeeCode: `E${stamp()}`.slice(0, 18), joinDate: "2024-01-01", salary: 600000 }
    });
    const empBody = await emp.json();
    const empPassword = empBody.initialPassword;
    expect(empPassword, "employee create did not return an initial password").toBeTruthy();

    await page.goto("/login");
    await page.locator('input[type="email"]').fill(empEmail);
    await page.locator('input[type="password"]').fill(empPassword);
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.waitForURL(/\/(onboarding|dashboard)/, { timeout: 30000 });

    await page.goto("/dashboard/employee", { waitUntil: "networkidle" });
    await page.waitForTimeout(1200);

    await expect(page.getByRole("heading", { name: /apply for leave/i })).toBeVisible();
    await page.getByLabel("Leave from date").fill("2026-10-05");
    await page.getByLabel("Leave to date").fill("2026-10-07");
    await page.getByLabel("Leave reason").fill("Family function");
    const calls = [];
    page.on("response", (r) => { if (r.request().method() === "POST" && /\/leaves$/.test(r.url())) calls.push(r.status()); });
    await page.getByRole("button", { name: /submit leave request/i }).click();
    await page.waitForTimeout(2500);
    expect(calls, `leave POST statuses: ${calls}`).toContain(201);
    await expect(page.getByText(/leave request submitted/i)).toBeVisible();
  });

  test("Statutory payroll policy derivation is editable (PUT /payroll/statutory/policy)", async ({ page, request }) => {
    const { email } = await admin(request);
    await login(page, email);
    await page.goto("/dashboard/payroll", { waitUntil: "networkidle" });
    await page.waitForTimeout(1500);

    const basic = page.getByLabel("Basic % of gross");
    await expect(basic).toBeVisible();
    await basic.fill("50");
    await page.getByLabel("HRA % of basic").fill("40");
    const putCalls = [];
    page.on("response", (r) => { if (r.request().method() === "PUT" && /statutory\/policy/.test(r.url())) putCalls.push(r.status()); });
    await page.getByRole("button", { name: /save derivation/i }).click();
    await page.waitForTimeout(2000);
    expect(putCalls, "policy PUT not fired").toContain(200);
    await expect(page.getByText(/salary derivation updated/i)).toBeVisible();
  });

  test("Platform console shows tenant detail (GET /platform/tenants/:id)", async ({ page, request }) => {
    await admin(request); // seed a tenant so the console has a row
    await page.goto("/platform", { waitUntil: "networkidle" });
    await page.waitForTimeout(800);

    await page.getByPlaceholder("Platform admin key").fill("e2e-platform-key-min-24-characters");
    await page.getByRole("button", { name: /enter console/i }).click();
    await page.waitForTimeout(2000);

    const detailBtn = page.getByRole("button", { name: /^details$/i });
    await expect(detailBtn.first()).toBeVisible();
    const calls = [];
    page.on("response", (r) => { if (/\/platform\/tenants\/[^/?]+$/.test(r.url())) calls.push(r.status()); });
    await detailBtn.first().click();
    await page.waitForTimeout(1500);
    expect(calls, "tenant detail not fetched").toContain(200);
    await expect(page.getByRole("dialog")).toBeVisible();
  });
});
