const { test, expect } = require("@playwright/test");
const fs = require("fs");
const path = require("path");

// axe-core is injected into the page rather than loaded from a CDN, so the run
// stays offline and is unaffected by the app's Content-Security-Policy.
const AXE = fs.readFileSync(path.join(__dirname, "..", "node_modules", "axe-core", "axe.min.js"), "utf8");

const API = "http://localhost:5000/api";
const stamp = () => `${Date.now()}${Math.floor(Math.random() * 10000)}`;
const PASSWORD = "Password123abc";
const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

// Pages reachable without a session.
const PUBLIC_ROUTES = ["/login", "/signup", "/forgot-password", "/reset-password", "/verify-email"];
// Authenticated pages, incl. the form-heavy ones that regressed historically.
const PRIVATE_ROUTES = [
  "/dashboard/admin", "/dashboard/hr", "/dashboard/recruiter", "/dashboard/staffing",
  "/dashboard/documents", "/dashboard/settings", "/dashboard/approvals",
  "/dashboard/payroll", "/dashboard/security", "/dashboard/people", "/dashboard/reports"
];

const scan = async (page) => {
  await page.addScriptTag({ content: AXE });
  return page.evaluate(async (tags) => {
    const res = await window.axe.run(document, { resultTypes: ["violations"], runOnly: { type: "tag", values: tags } });
    return res.violations.map((v) => ({
      id: v.id,
      impact: v.impact,
      help: v.help,
      nodes: v.nodes.map((n) => n.html.slice(0, 160))
    }));
  }, WCAG);
};

const describeViolations = (route, violations) =>
  `${route} has ${violations.reduce((s, v) => s + v.nodes.length, 0)} WCAG violation(s):\n` +
  violations.map((v) => `  [${v.impact}] ${v.id} — ${v.help}\n` + v.nodes.map((n) => `      ${n}`).join("\n")).join("\n");

test.describe("accessibility (axe, WCAG 2.1 A/AA)", () => {
  for (const route of PUBLIC_ROUTES) {
    test(`no WCAG violations: ${route}`, async ({ page }) => {
      await page.goto(route, { waitUntil: "networkidle" });
      const violations = await scan(page);
      expect(violations, describeViolations(route, violations)).toEqual([]);
    });
  }

  test("no WCAG violations across authenticated dashboards", async ({ page, request }) => {
    test.setTimeout(180000);
    const email = `a11y+${stamp()}@example.test`;
    const reg = await request.post(`${API}/auth/register-company-admin`, {
      data: { companyName: `A11y Co ${stamp()}`, adminName: "A11y Admin", email, password: PASSWORD }
    });
    expect(reg.ok(), `signup failed: ${reg.status()}`).toBeTruthy();

    await page.goto("/login");
    await page.locator('input[type="email"]').fill(email);
    await page.locator('input[type="password"]').fill(PASSWORD);
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.waitForURL(/\/(onboarding|dashboard)/, { timeout: 30000 });

    const failures = [];
    for (const route of PRIVATE_ROUTES) {
      await page.goto(route, { waitUntil: "networkidle" });
      await page.waitForTimeout(600); // let client-side fetches paint
      const violations = await scan(page);
      if (violations.length) failures.push(describeViolations(route, violations));
    }
    expect(failures, failures.join("\n\n")).toEqual([]);
  });
});
