const dns = require("dns");
dns.setServers(["8.8.8.8", "8.8.4.4"]);
require("dotenv").config();
const mongoose = require("mongoose");
const { assertProductionEnv } = require("./config/assertProductionEnv");
assertProductionEnv();
const app = require("./app");
const connectDB = require("./config/db");
const { seedSubscriptionPlans, backfillCompanySlugs, ensureTrialDefaults } = require("./services/seedPlans");
const { logger } = require("./config/observability");

const PORT = process.env.PORT || 5000;

const trustHops = Number(process.env.TRUST_PROXY_HOPS || 0);
if (trustHops > 0) {
  app.set("trust proxy", trustHops);
}

const bootstrap = async () => {
  try {
    await connectDB();
    await seedSubscriptionPlans();
    await backfillCompanySlugs();
    await ensureTrialDefaults();

    // Daily scheduled jobs (leave accrual, trial reminders). Disable with
    // DISABLE_CRON=1 (e.g. on replicas so only one instance runs them).
    if (process.env.DISABLE_CRON !== "1") {
      const cron = require("node-cron");
      const { runDailyJobs } = require("./services/scheduledJobs");
      cron.schedule(process.env.CRON_DAILY || "0 2 * * *", runDailyJobs);
    }

    const server = app.listen(PORT, () => {
      console.log(`TalentOS backend running on port ${PORT}`);
    });

    // Graceful shutdown for zero-downtime deploys/rollbacks: the platform (Render)
    // sends SIGTERM, so stop accepting new connections, let in-flight requests
    // drain, close the DB connection, then exit. A failsafe timer force-exits if
    // draining stalls, so a stuck connection can't block the rollout.
    let shuttingDown = false;
    const shutdown = (signal) => {
      if (shuttingDown) return;
      shuttingDown = true;
      logger.info({ signal }, "Shutting down gracefully");
      server.close(async () => {
        try {
          await mongoose.connection.close();
        } catch (err) {
          logger.warn({ err: err.message }, "Error closing Mongo connection during shutdown");
        }
        process.exit(0);
      });
      setTimeout(() => {
        logger.warn("Forced exit — connections did not drain in time");
        process.exit(1);
      }, 10000).unref();
    };
    process.on("SIGTERM", () => shutdown("SIGTERM"));
    process.on("SIGINT", () => shutdown("SIGINT"));
  } catch (error) {
    console.error("Failed to bootstrap server:", error.message);
    process.exit(1);
  }
};

bootstrap();
