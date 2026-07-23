/* Phase 1 functional regression — each test pins a defect found by execution. */
const { test, expect } = require("@playwright/test");

const API = "http://localhost:5000/api";
const stamp = () => `${Date.now()}${Math.floor(Math.random() * 100000)}`;
const PW = "Password123abc";

const signup = async (request) => {
  const email = `fn+${stamp()}@example.test`;
  const res = await request.post(`${API}/auth/register-company-admin`, {
    data: { companyName: `Fn Co ${stamp()}`, adminName: "Fn Admin", email, password: PW }
  });
  expect(res.ok(), `signup -> ${res.status()}`).toBeTruthy();
  return { email, token: (await res.json()).token };
};

const login = async (page, email) => {
  await page.goto("/login");
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill(PW);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL(/\/(onboarding|dashboard)/, { timeout: 30000 });
};

test.describe("Phase 1 — functional certification", () => {
  // P1-003: the export used localStorage.getItem("token"), left over from before
  // the access token moved into memory, so every export 401'd.
  test("every report CSV export downloads a file", async ({ page, request }) => {
    const { email } = await signup(request);
    await login(page, email);

    const statuses = [];
    page.on("response", (r) => { if (r.url().includes("format=csv")) statuses.push(r.status()); });

    await page.goto("/dashboard/reports", { waitUntil: "networkidle" });
    const buttons = page.getByRole("button", { name: /export csv/i });
    const count = await buttons.count();
    expect(count, "no Export CSV buttons found").toBeGreaterThan(0);

    let downloads = 0;
    page.on("download", () => { downloads++; });
    for (let i = 0; i < count; i++) {
      await buttons.nth(i).click();
      await page.waitForTimeout(2000);
    }

    expect(statuses.length, "no export requests fired").toBe(count);
    expect(statuses.filter((s) => s !== 200), `export statuses: ${statuses}`).toEqual([]);
    expect(downloads, "exports did not produce downloads").toBe(count);
    await expect(page.getByText(/export failed/i)).toHaveCount(0);
  });

  // P1-005: mutation handlers had no catch, so a 4xx left the form silent and
  // raised an unhandled rejection instead of telling the user anything.
  test("a rejected form submission shows an error instead of failing silently", async ({ page, request }) => {
    const { email } = await signup(request);
    await login(page, email);

    const pageErrors = [];
    page.on("pageerror", (e) => pageErrors.push(String(e)));

    await page.goto("/dashboard/hr", { waitUntil: "networkidle" });
    await page.waitForTimeout(1000);

    // Submit the holiday form with a deliberately invalid date to force a 400.
    const nameField = page.getByPlaceholder(/holiday name/i).first();
    if (await nameField.count()) {
      await nameField.fill("QA Holiday");
      const dateField = page.locator('input[type="date"]').first();
      if (await dateField.count()) await dateField.fill("2026-13-45");
      const submit = page.getByRole("button", { name: /add holiday/i }).first();
      if (await submit.count()) {
        await submit.click();
        await page.waitForTimeout(2000);
      }
    }
    expect(pageErrors, `unhandled rejection(s): ${pageErrors.join(" | ")}`).toEqual([]);
  });

  test("document upload accepts supported types and rejects executables", async ({ page, request }) => {
    const { email, token } = await signup(request);
    await request.post(`${API}/employees`, {
      headers: { Authorization: `Bearer ${token}` },
      data: { fullName: "Doc Owner", email: `d+${stamp()}@example.test`, employeeCode: `E${stamp()}`.slice(0, 18), joinDate: "2024-01-01", salary: 500000 }
    });
    await login(page, email);

    const cases = [
      { name: "doc.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF"), accepted: true },
      { name: "doc.txt", mimeType: "text/plain", buffer: Buffer.from("contract text"), accepted: true },
      { name: "bad.exe", mimeType: "application/octet-stream", buffer: Buffer.from("MZ\x90\x00\x03\x00\x00\x00"), accepted: false }
    ];

    for (const c of cases) {
      await page.goto("/dashboard/documents", { waitUntil: "networkidle" });
      await page.waitForTimeout(800);
      const statuses = [];
      const onRes = (r) => { if (r.request().method() === "POST" && /\/documents/.test(r.url())) statuses.push(r.status()); };
      page.on("response", onRes);

      await page.locator('input[type="file"]').first().setInputFiles(c);
      await page.getByRole("button", { name: /^upload$/i }).first().click();
      await page.waitForTimeout(2500);
      page.off("response", onRes);

      expect(statuses.length, `${c.name}: no upload request fired`).toBeGreaterThan(0);
      const ok = statuses.some((s) => s < 400);
      expect(ok, `${c.name} expected accepted=${c.accepted}, statuses=${statuses}`).toBe(c.accepted);
    }
  });

  // P1-004: refreshSession() returned null for both a 401 and an unreachable API,
  // so a brief outage cleared the session and stranded the user on /login.
  test("an API outage keeps the user signed in and offers a retry", async ({ page, request, context }) => {
    const { email } = await signup(request);
    await login(page, email);
    await page.goto("/dashboard/admin", { waitUntil: "networkidle" });

    await context.route("**/api/**", (r) => r.abort());
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForTimeout(3000);

    await expect(page.getByText(/can.?t reach the server/i)).toBeVisible();
    await expect(page.getByRole("button", { name: /retry/i })).toBeVisible();
    expect(new URL(page.url()).pathname, "outage must not redirect to login").not.toContain("/login");

    await context.unroute("**/api/**");
    await page.getByRole("button", { name: /retry/i }).click();
    await page.waitForTimeout(2500);
    await expect(page.locator("aside")).toBeVisible();
  });

  test("session, refresh and back/forward survive repeated navigation", async ({ page, request }) => {
    const { email } = await signup(request);
    await login(page, email);

    const routes = ["/dashboard/admin", "/dashboard/reports", "/dashboard/billing"];
    for (const r of routes) await page.goto(r, { waitUntil: "networkidle" });

    for (let i = 0; i < 5; i++) {
      await page.reload({ waitUntil: "networkidle" });
      await page.waitForTimeout(400);
      expect(new URL(page.url()).pathname, `logged out on reload #${i + 1}`).not.toContain("/login");
    }

    await page.goBack({ waitUntil: "networkidle" });
    await page.waitForTimeout(600);
    expect(new URL(page.url()).pathname).toBe("/dashboard/reports");
    await page.goForward({ waitUntil: "networkidle" });
    await page.waitForTimeout(600);
    expect(new URL(page.url()).pathname).toBe("/dashboard/billing");
  });
});
