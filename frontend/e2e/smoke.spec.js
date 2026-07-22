const { test, expect, request: playwrightRequest } = require("@playwright/test");

// Direct API origin (bypasses the Next dev proxy). Auth cookies are keyed by host
// (`localhost`), not port, so a session minted here is honoured by the browser too.
const API = "http://localhost:5000/api";

// Unique per-run identity so tests don't collide on the shared in-memory DB.
const stamp = () => `${Date.now()}${Math.floor(Math.random() * 1000)}`;
const PASSWORD = "Password123abc";

// Fill the signup form and submit. Fresh admins land on /onboarding.
const signupViaUI = async (page, email) => {
  await page.goto("/signup");
  await page.getByPlaceholder("Acme Inc.").fill(`E2E Co ${stamp()}`);
  await page.getByPlaceholder("Jane Doe").fill("E2E Admin");
  await page.getByPlaceholder("you@company.com").fill(email);
  await page.locator('input[type="password"]').fill(PASSWORD);
  await page.getByRole("button", { name: "Create workspace" }).click();
};

// Create a workspace + admin straight against the API, in an isolated cookie jar,
// so the browser context stays signed-out for a clean login-form test.
const createAccountViaApi = async (email) => {
  const ctx = await playwrightRequest.newContext();
  const res = await ctx.post(`${API}/auth/register-company-admin`, {
    data: { companyName: `API Co ${stamp()}`, adminName: "API Admin", email, password: PASSWORD }
  });
  expect(res.ok(), `register-company-admin -> ${res.status()}`).toBeTruthy();
  await ctx.dispose();
};

test.describe("TalentOS frontend smoke", () => {
  test("login page renders with its form", async ({ page }) => {
    await page.goto("/login");
    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
    await expect(page.locator('input[type="email"]')).toBeVisible();
    await expect(page.locator('input[type="password"]')).toBeVisible();
    await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
  });

  test("signup page renders with its form", async ({ page }) => {
    await page.goto("/signup");
    await expect(page.getByRole("heading", { name: /create your workspace/i })).toBeVisible();
    await expect(page.getByRole("button", { name: "Create workspace" })).toBeVisible();
  });

  test("signup creates a workspace and lands authenticated", async ({ page }) => {
    await signupViaUI(page, `admin+${stamp()}@e2e.test`);
    // Fresh admin is routed to onboarding after signup.
    await expect(page).toHaveURL(/\/onboarding/, { timeout: 20000 });
    await expect(page.getByText(/welcome to/i).first()).toBeVisible();
  });

  test("session rehydrates from the refresh cookie on a hard reload", async ({ page }) => {
    await signupViaUI(page, `rehydrate+${stamp()}@e2e.test`);
    await expect(page).toHaveURL(/\/onboarding/, { timeout: 20000 });

    // Hard-navigate to a protected page. The in-memory access token is dropped on
    // full load; AuthGuard must rehydrate from the httpOnly refresh cookie
    // (exercises TOS-013) instead of bouncing to /login.
    await page.goto("/dashboard/security");
    await expect(page.getByRole("heading", { name: /security & integrations/i })).toBeVisible({ timeout: 20000 });
    await expect(page).toHaveURL(/\/dashboard\/security/);
  });

  test("login form authenticates a returning user", async ({ page }) => {
    const email = `login+${stamp()}@e2e.test`;
    await createAccountViaApi(email); // account exists; browser context is signed-out

    await page.goto("/login");
    await page.locator('input[type="email"]').fill(email);
    await page.locator('input[type="password"]').fill(PASSWORD);
    await page.getByRole("button", { name: "Sign in" }).click();

    // A successful login routes the admin into the authenticated app.
    await expect(page).toHaveURL(/\/(onboarding|dashboard)/, { timeout: 20000 });
  });

  test("unauthenticated protected route redirects to login", async ({ page }) => {
    await page.context().clearCookies();
    await page.goto("/dashboard/reports");
    await expect(page).toHaveURL(/\/login/, { timeout: 20000 });
  });
});
