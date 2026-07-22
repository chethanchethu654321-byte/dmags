const { defineConfig, devices } = require("@playwright/test");

/**
 * Frontend smoke suite. Playwright's own headless Chromium (independent of any
 * IDE browser pane) drives the real app against an in-memory API.
 */
module.exports = defineConfig({
  testDir: "./e2e",
  timeout: 45000,
  expect: { timeout: 10000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"]],
  use: {
    baseURL: "http://localhost:3000",
    headless: true,
    trace: "on-first-retry"
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  // Start the API (in-memory Mongo) and the Next dev server for the run.
  webServer: [
    {
      command: "node scripts/e2e-server.js",
      cwd: "../backend",
      url: "http://localhost:5000/health",
      reuseExistingServer: !process.env.CI,
      timeout: 180000
    },
    {
      command: "npm run dev",
      url: "http://localhost:3000/login",
      reuseExistingServer: !process.env.CI,
      timeout: 180000
    }
  ]
});
