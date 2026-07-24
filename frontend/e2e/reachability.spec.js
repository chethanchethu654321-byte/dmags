/* Reachability — workflows that previously existed only as API endpoints must now
   be completable through the UI. Each test drives the browser only. */
const { test, expect } = require("@playwright/test");

const API = "http://localhost:5000/api";
const stamp = () => `${Date.now()}${Math.floor(Math.random() * 100000)}`;
const PW = "Password123abc";

async function tenant(request, seed = {}) {
  const email = `rc+${stamp()}@example.test`;
  const reg = await request.post(`${API}/auth/register-company-admin`, {
    data: { companyName: `RC Co ${stamp()}`, adminName: "RC Admin", email, password: PW }
  });
  expect(reg.ok(), `signup -> ${reg.status()}`).toBeTruthy();
  const H = { Authorization: `Bearer ${(await reg.json()).token}` };
  const out = { email, H };

  if (seed.employee || seed.leave || seed.placement) {
    const emp = await request.post(`${API}/employees`, {
      headers: H,
      data: { fullName: "Vikram Singh", email: `e+${stamp()}@example.test`, employeeCode: `E${stamp()}`.slice(0, 18), joinDate: "2024-03-01", salary: 800000, designation: "Engineer", department: "Eng" }
    });
    out.employeeId = (await emp.json())._id;
  }
  if (seed.leave) {
    await request.post(`${API}/leaves`, {
      headers: H,
      data: { employeeId: out.employeeId, leaveType: "Casual", fromDate: "2026-10-05", toDate: "2026-10-07", reason: "Family function" }
    });
  }
  if (seed.job) {
    const job = await request.post(`${API}/jobs`, {
      headers: H, data: { title: "Backend Engineer", department: "Eng", location: "Remote", employmentType: "Full-time", description: "Build APIs" }
    });
    out.jobId = (await job.json())._id;
  }
  if (seed.placement) {
    const cl = await request.post(`${API}/staffing/clients`, { headers: H, data: { name: `Acme ${stamp()}`, contactName: "Jane" } });
    out.clientId = (await cl.json())._id;
    const pl = await request.post(`${API}/staffing/placements`, {
      headers: H, data: { employeeId: out.employeeId, clientId: out.clientId, billRate: 5000, payRate: 3500, startDate: "2026-08-01" }
    });
    out.placementId = (await pl.json())._id;
    await request.post(`${API}/staffing/timesheets`, {
      headers: H, data: { placementId: out.placementId, periodStart: "2026-08-01", periodEnd: "2026-08-15", hours: 80 }
    });
  }
  return out;
}

async function login(page, email) {
  await page.goto("/login");
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill(PW);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL(/\/(onboarding|dashboard)/, { timeout: 30000 });
}

test.describe("workflows reachable through the UI", () => {
  test("a leave request can be approved from the HR dashboard", async ({ page, request }) => {
    const { email } = await tenant(request, { employee: true, leave: true });
    await login(page, email);
    await page.goto("/dashboard/hr", { waitUntil: "networkidle" });

    const approve = page.getByRole("button", { name: /^approve$/i }).first();
    await expect(approve, "no Approve control on the leave queue").toBeVisible();

    const calls = [];
    page.on("response", (r) => { if (/\/leaves\/[^/]+\/status/.test(r.url())) calls.push(r.status()); });
    await approve.click();
    await page.waitForTimeout(2500);

    expect(calls, "approve did not call the leave status endpoint").toContain(200);
    await expect(page.getByText(/leave approved/i)).toBeVisible();
  });

  test("a job can be edited and deleted from the recruiter dashboard", async ({ page, request }) => {
    const { email } = await tenant(request, { job: true });
    await login(page, email);
    await page.goto("/dashboard/recruiter", { waitUntil: "networkidle" });
    await page.waitForTimeout(1000);

    await page.getByRole("button", { name: /^edit$/i }).first().click();
    await page.waitForTimeout(500);
    const title = page.getByLabel("Edit job title");
    await title.fill("Backend Engineer II");
    const puts = [];
    page.on("response", (r) => { if (r.request().method() === "PUT" && /\/jobs\//.test(r.url())) puts.push(r.status()); });
    await page.getByRole("button", { name: /^save$/i }).first().click();
    await page.waitForTimeout(2500);
    expect(puts, "job update did not fire").toContain(200);
    // assert on the rendered job list rather than a bare text lookup, so the
    // check is about what the user sees in that list specifically
    const jobList = page.locator("ul").filter({ hasText: "Job ID" }).first();
    await expect(jobList).toContainText("Backend Engineer II", { timeout: 15000 });

    const dels = [];
    page.on("response", (r) => { if (r.request().method() === "DELETE" && /\/jobs\//.test(r.url())) dels.push(r.status()); });
    await page.getByRole("button", { name: /^delete$/i }).first().click();
    await page.waitForTimeout(2500);
    expect(dels.length, "job delete did not fire").toBeGreaterThan(0);
  });

  test("a timesheet can be approved and invoiced from the staffing dashboard", async ({ page, request }) => {
    const { email } = await tenant(request, { employee: true, placement: true });
    await login(page, email);
    await page.goto("/dashboard/staffing", { waitUntil: "networkidle" });
    await page.waitForTimeout(1000);

    const approve = page.getByRole("button", { name: /^approve$/i }).first();
    await expect(approve, "no timesheet Approve control").toBeVisible();
    const tsCalls = [];
    page.on("response", (r) => { if (/\/timesheets\/[^/]+\/status/.test(r.url())) tsCalls.push(r.status()); });
    await approve.click();
    await page.waitForTimeout(2500);
    expect(tsCalls, "timesheet approval did not fire").toContain(200);

    const gen = page.getByRole("button", { name: /generate invoice/i }).first();
    await expect(gen, "no Generate invoice control after approval").toBeVisible();
    const invCalls = [];
    page.on("response", (r) => { if (/invoices\/from-timesheet/.test(r.url())) invCalls.push(r.status()); });
    await gen.click();
    await page.waitForTimeout(3000);
    expect(invCalls.some((s) => s < 400), `invoice generation statuses: ${invCalls}`).toBeTruthy();

    // the invoice now exists and its status is changeable from the table
    const statusSelect = page.locator('select[aria-label^="Status for invoice"]').first();
    await expect(statusSelect, "invoice row has no status control").toBeVisible();
    const stCalls = [];
    page.on("response", (r) => { if (/\/invoices\/[^/]+\/status/.test(r.url())) stCalls.push(r.status()); });
    await statusSelect.selectOption("Sent");
    await page.waitForTimeout(2500);
    expect(stCalls, "invoice status change did not fire").toContain(200);
  });

  test("vendors and client submissions can be created from the staffing dashboard", async ({ page, request }) => {
    const { email } = await tenant(request, { employee: true, placement: true });
    await login(page, email);
    await page.goto("/dashboard/staffing", { waitUntil: "networkidle" });
    await page.waitForTimeout(1000);

    await page.getByLabel("Vendor name").fill(`Vendor ${stamp()}`);
    const vCalls = [];
    page.on("response", (r) => { if (r.request().method() === "POST" && /\/staffing\/vendors/.test(r.url())) vCalls.push(r.status()); });
    await page.getByRole("button", { name: /add vendor/i }).click();
    await page.waitForTimeout(2500);
    expect(vCalls, "vendor create did not fire").toContain(201);
    await expect(page.getByText(/vendor added/i)).toBeVisible();

    await page.getByLabel("Client for submission").selectOption({ index: 1 });
    await page.getByLabel("Role submitted for").fill("Backend Engineer");
    const sCalls = [];
    page.on("response", (r) => { if (r.request().method() === "POST" && /\/staffing\/submissions/.test(r.url())) sCalls.push(r.status()); });
    await page.getByRole("button", { name: /submit to client/i }).click();
    await page.waitForTimeout(2500);
    expect(sCalls, "submission create did not fire").toContain(201);

    const subStatus = page.locator('select[aria-label^="Status for submission"]').first();
    await expect(subStatus).toBeVisible();
    const ssCalls = [];
    page.on("response", (r) => { if (/\/submissions\/[^/]+\/status/.test(r.url())) ssCalls.push(r.status()); });
    await subStatus.selectOption("Interviewing");
    await page.waitForTimeout(2500);
    expect(ssCalls, "submission status change did not fire").toContain(200);
  });

  test("admin can list teammates and run GDPR export + password reset from settings", async ({ page, request }) => {
    const { email, H } = await tenant(request);
    const target = `t+${stamp()}@example.test`;
    const mk = await request.post(`${API}/company/users`, { headers: H, data: { name: "Target User", email: target, password: PW, role: "Employee" } });
    expect(mk.ok(), `create user -> ${mk.status()}`).toBeTruthy();

    await login(page, email);
    await page.goto("/dashboard/settings", { waitUntil: "networkidle" });
    await page.waitForTimeout(1000);

    // the teammate list must render the newly created user
    await expect(page.getByText(target)).toBeVisible();

    // GDPR data-subject export downloads a JSON file
    const [download] = await Promise.all([
      page.waitForEvent("download", { timeout: 20000 }),
      page.getByRole("button", { name: /export data/i }).first().click()
    ]);
    expect(download.suggestedFilename()).toMatch(/data-subject.*\.json/);

    // admin password reset returns a one-time password and shows it
    const resetCalls = [];
    page.on("response", (r) => { if (/users\/[^/]+\/reset-password/.test(r.url())) resetCalls.push(r.status()); });
    await page.getByRole("button", { name: /reset password/i }).first().click();
    await page.waitForTimeout(2500);
    expect(resetCalls, "reset-password did not fire").toContain(200);
    await expect(page.getByText(/new password for/i)).toBeVisible();
  });

  test("the header polls the unread-notification count", async ({ page, request }) => {
    const { email } = await tenant(request);
    await login(page, email);

    const calls = [];
    page.on("response", (r) => { if (/notifications\/unread-count/.test(r.url())) calls.push(r.status()); });
    await page.goto("/dashboard/admin", { waitUntil: "networkidle" });
    await page.waitForTimeout(1500);

    await expect(page.getByRole("link", { name: /notifications/i }).first()).toBeVisible();
    expect(calls, "unread-count endpoint was never polled").toContain(200);
  });
});
