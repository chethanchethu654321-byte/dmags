// Boots the API against an in-memory MongoDB replica set for end-to-end tests.
// Used by Playwright's webServer so E2E runs without a real mongod. Not for prod.
const { MongoMemoryReplSet } = require("mongodb-memory-server");

(async () => {
  const rs = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  process.env.MONGO_URI = rs.getUri();
  process.env.JWT_SECRET = process.env.JWT_SECRET || "e2e-secret";
  process.env.PORT = process.env.PORT || "5000";
  process.env.NODE_ENV = "development"; // open CORS + skip origin checks for localhost E2E
  process.env.DISABLE_CRON = "1";
  // Fixed test key so the platform-console E2E can authenticate deterministically
  // (>= 24 chars required). Test-only launcher — never used in production.
  process.env.PLATFORM_ADMIN_KEY = process.env.PLATFORM_ADMIN_KEY || "e2e-platform-key-min-24-characters";
  // eslint-disable-next-line no-console
  console.log("[e2e-server] in-memory Mongo ready:", process.env.MONGO_URI);
  require("../src/server");

  const shutdown = async () => {
    try {
      await rs.stop();
    } catch {
      /* ignore */
    }
    process.exit(0);
  };
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
})();
