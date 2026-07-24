/* Merged payroll: bonus/component/revision are enterable on the statutory page
   and flow into the payslip run; finalize → mark paid works; basic payroll UI is
   gone. Browser-only. */
const { test, expect } = require("@playwright/test");

const API = "http://localhost:5000/api";
const stamp = () => `${Date.now()}${Math.floor(Math.random() * 100000)}`;
const PW = "Password123abc";

async function seed(request) {
  const email = `pm+${stamp()}@example.test`;
  const reg = await request.post(`${API}/auth/register-company-admin`, {
    data: { companyName: `PM Co ${stamp()}`, adminName: "PM Admin", email, password: PW }
  });
  expect(reg.ok()).toBeTruthy();
  const H = { Authorization: `Bearer ${(await reg.json()).token}` };
  await request.post(`${API}/employees`, {
    headers: H,
    data: { fullName: "Payroll Emp", email: `e+${stamp()}@example.test`, employeeCode: `E${stamp()}`.slice(0, 18), joinDate: "2024-01-01", salary: 900000, designation: "Engineer", department: "Eng" }
  });
  return { email };
}
const login = async (page, email) => {
  await page.goto("/login");
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill(PW);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL(/\/(onboarding|dashboard)/, { timeout: 30000 });
};

test.describe("merged payroll", () => {
  test("bonus, component and salary revision are enterable on the payroll page", async ({ page, request }) => {
    const { email } = await seed(request);
    await login(page, email);
    await page.goto("/dashboard/payroll", { waitUntil: "networkidle" });
    await page.waitForTimeout(1500);

    // bonus
    await page.getByLabel("Bonus employee").selectOption({ index: 1 });
    await page.getByLabel("Bonus amount").fill("5000");
    const bonusCalls = [];
    page.on("response", (r) => { if (/payroll-advanced\/bonus/.test(r.url())) bonusCalls.push(r.status()); });
    await page.getByRole("button", { name: /record bonus/i }).click();
    await page.waitForTimeout(1500);
    expect(bonusCalls, `bonus statuses: ${bonusCalls}`).toContain(201);

    // component
    await page.getByLabel("Component employee").selectOption({ index: 1 });
    await page.getByLabel("Component name").fill("Internet");
    await page.getByLabel("Component amount").fill("1500");
    const compCalls = [];
    page.on("response", (r) => { if (/payroll-advanced\/components/.test(r.url())) compCalls.push(r.status()); });
    await page.getByRole("button", { name: /add component/i }).click();
    await page.waitForTimeout(1500);
    expect(compCalls, `component statuses: ${compCalls}`).toContain(201);

    // salary revision
    await page.getByLabel("Revision employee").selectOption({ index: 1 });
    await page.getByLabel("Revised annual salary").fill("1100000");
    await page.getByLabel("Revision effective date").fill("2026-09-01");
    const revCalls = [];
    page.on("response", (r) => { if (r.request().method() === "POST" && /salary-revision/.test(r.url())) revCalls.push(r.status()); });
    await page.getByRole("button", { name: /revise salary/i }).click();
    await page.waitForTimeout(1500);
    expect(revCalls, `revision statuses: ${revCalls}`).toContain(201);
  });

  test("running payroll with no CTC uses the fallback salary; finalize then mark paid", async ({ page, request }) => {
    const { email } = await seed(request);
    await login(page, email);
    await page.goto("/dashboard/payroll", { waitUntil: "networkidle" });
    await page.waitForTimeout(1500);

    // run with only an employee selected (no CTC / structure) → backend falls back to salary/12
    await page.getByLabel("Employee", { exact: true }).selectOption({ index: 1 });
    const runCalls = [];
    page.on("response", (r) => { if (/statutory\/run/.test(r.url())) runCalls.push(r.status()); });
    await page.getByRole("button", { name: /compute payslip/i }).click();
    await page.waitForTimeout(2500);
    expect(runCalls, `run statuses: ${runCalls}`).toContain(200);

    // finalize the freshly-created draft payslip
    const finCalls = [];
    page.on("response", (r) => { if (/payslips\/[^/]+\/finalize/.test(r.url())) finCalls.push(r.status()); });
    await page.getByRole("button", { name: /^finalize$/i }).first().click();
    await page.waitForTimeout(2000);
    expect(finCalls, "finalize not fired").toContain(200);

    // then mark it paid
    const payCalls = [];
    page.on("response", (r) => { if (/payslips\/[^/]+\/pay/.test(r.url())) payCalls.push(r.status()); });
    await page.getByRole("button", { name: /mark paid/i }).first().click();
    await page.waitForTimeout(2000);
    expect(payCalls, "mark-paid not fired").toContain(200);
  });

  test("basic payroll is gone from the sidebar; one Payroll entry remains", async ({ page, request }) => {
    const { email } = await seed(request);
    await login(page, email);
    await page.goto("/dashboard/admin", { waitUntil: "networkidle" });
    await page.waitForTimeout(1000);
    const aside = page.locator("aside");
    await expect(aside.getByRole("link", { name: /basic payroll/i })).toHaveCount(0);
    await expect(aside.getByRole("link", { name: /statutory payroll/i })).toHaveCount(0);
    await expect(aside.getByRole("link", { name: "Payroll", exact: true })).toHaveCount(1);
  });

  test("the retired basic run endpoint returns 404", async ({ request }) => {
    const email = `pr+${stamp()}@example.test`;
    const reg = await request.post(`${API}/auth/register-company-admin`, { data: { companyName: `PR ${stamp()}`, adminName: "PR", email, password: PW } });
    const token = (await reg.json()).token;
    const res = await request.post(`${API}/payroll`, { headers: { Authorization: `Bearer ${token}` }, data: { employeeId: "x", month: "2026-07", baseSalary: 1000 } });
    expect(res.status()).toBe(404);
  });
});
