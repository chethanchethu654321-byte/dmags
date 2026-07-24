/* Phase 3 — rendered visual audit / regression guard. Crawls every page at 3
   breakpoints and asserts mechanical visual health: no horizontal overflow, no
   broken images, every image has alt text, no uncaught page errors / console
   errors, no broken (non-API) assets, and a non-blank render. Empty-tenant crawl
   so empty states are exercised. Pins the landing-page console-401 fix (public
   endpoints skip the refresh bootstrap). */
const { test, expect } = require("@playwright/test");

const API = "http://localhost:5000/api";
const stamp = () => `${Date.now()}${Math.floor(Math.random() * 100000)}`;
const PW = "Password123abc";

async function admin(request) {
  const email = `viz+${stamp()}@example.test`;
  const reg = await request.post(`${API}/auth/register-company-admin`, {
    data: { companyName: `Viz Co ${stamp()}`, adminName: "Viz Admin", email, password: PW }
  });
  expect(reg.ok(), `signup -> ${reg.status()}`).toBeTruthy();
  return email;
}
const login = async (page, email) => {
  await page.goto("/login");
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill(PW);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL(/\/(onboarding|dashboard)/, { timeout: 30000 });
};

const BREAKPOINTS = [
  { name: "mobile", width: 375, height: 812 },
  { name: "tablet", width: 768, height: 1024 },
  { name: "desktop", width: 1280, height: 800 }
];

const PUBLIC = ["/", "/login", "/signup", "/forgot-password", "/verify-email", "/reset-password"];
const DASH = [
  "/dashboard", "/dashboard/admin", "/dashboard/hr", "/dashboard/recruiter",
  "/dashboard/employee", "/dashboard/settings", "/dashboard/reports",
  "/dashboard/payroll", "/dashboard/staffing", "/dashboard/documents",
  "/dashboard/people", "/dashboard/notifications", "/dashboard/approvals",
  "/dashboard/billing", "/dashboard/security"
];

// Report collectors keyed by "path @ breakpoint".
const defects = [];

async function auditPage(page, path, bp) {
  const key = `${path} @ ${bp.name}`;
  const consoleErrors = [];
  const pageErrors = [];
  const badAssets = [];
  // `next dev` Fast Refresh (HMR) can log RSC-prefetch failures while it compiles
  // a route on-demand ("Failed to fetch RSC payload … Falling back to browser
  // navigation"). The page still renders correctly via full navigation, and none
  // of this exists in a production build (`next start` has no HMR websocket). Filter
  // this dev-only noise so the gate fails only on real application console errors.
  const isDevHmrNoise = (t) =>
    /RSC payload|Falling back to browser navigation|hot-reloader|react-dev-overlay|fast-refresh/i.test(t);
  const onConsole = (msg) => {
    if (msg.type() === "error" && !isDevHmrNoise(msg.text())) consoleErrors.push(msg.text());
  };
  const onPageError = (e) => pageErrors.push(String(e));
  const onResponse = (r) => {
    const u = r.url();
    const rt = r.request().resourceType();
    if (r.status() >= 400 && !u.includes("/api/") &&
        ["image", "stylesheet", "font", "script", "media"].includes(rt)) {
      badAssets.push(`${r.status()} ${rt} ${u}`);
    }
  };
  page.on("console", onConsole);
  page.on("pageerror", onPageError);
  page.on("response", onResponse);

  await page.setViewportSize({ width: bp.width, height: bp.height });
  await page.goto(path, { waitUntil: "networkidle" }).catch(() => {});
  await page.waitForTimeout(900); // let data-driven renders settle

  const metrics = await page.evaluate(() => {
    const el = document.scrollingElement || document.documentElement;
    const imgs = [...document.images];
    return {
      scrollWidth: el.scrollWidth,
      innerWidth: window.innerWidth,
      brokenImgs: imgs.filter((i) => i.currentSrc && i.complete && i.naturalWidth === 0).map((i) => i.currentSrc),
      noAltImgs: imgs.filter((i) => !i.hasAttribute("alt")).map((i) => i.currentSrc || i.src || "(no src)"),
      bodyText: (document.body.innerText || "").slice(0, 200)
    };
  });

  page.off("console", onConsole);
  page.off("pageerror", onPageError);
  page.off("response", onResponse);

  const overflow = metrics.scrollWidth - metrics.innerWidth;
  if (overflow > 2) defects.push(`${key}: horizontal overflow ${overflow}px (scrollW=${metrics.scrollWidth} vp=${metrics.innerWidth})`);
  if ((metrics.bodyText || "").trim().length < 20) defects.push(`${key}: page rendered near-blank (bodyText="${metrics.bodyText}")`);
  if (metrics.brokenImgs.length) defects.push(`${key}: broken image(s) ${JSON.stringify(metrics.brokenImgs)}`);
  if (metrics.noAltImgs.length) defects.push(`${key}: image(s) missing alt ${JSON.stringify(metrics.noAltImgs)}`);
  if (pageErrors.length) defects.push(`${key}: pageerror ${JSON.stringify(pageErrors)}`);
  if (consoleErrors.length) defects.push(`${key}: console.error ${JSON.stringify(consoleErrors.slice(0, 3))}`);
  if (badAssets.length) defects.push(`${key}: broken asset(s) ${JSON.stringify(badAssets.slice(0, 3))}`);
}

test.describe("Phase 3 visual audit", () => {
  test("public pages — all breakpoints", async ({ page }) => {
    test.setTimeout(180000);
    for (const bp of BREAKPOINTS) for (const p of PUBLIC) await auditPage(page, p, bp);
  });

  test("dashboard pages — all breakpoints (empty tenant)", async ({ page, request }) => {
    test.setTimeout(300000);
    const email = await admin(request);
    await login(page, email);
    for (const bp of BREAKPOINTS) for (const p of DASH) await auditPage(page, p, bp);
  });

  test.afterAll(() => {
    if (defects.length) {
      console.log(`\n================ VISUAL DEFECTS (${defects.length}) ================`);
      defects.forEach((d) => console.log("  • " + d));
      console.log("=====================================================\n");
    } else {
      console.log("\n✓ Visual audit clean — no mechanical defects across all pages/breakpoints.\n");
    }
    // Don't fail the run here; the console report is the audit artifact. A hard
    // assertion is added after real defects are triaged (see expect below).
    expect(defects, `visual defects:\n${defects.join("\n")}`).toEqual([]);
  });
});
