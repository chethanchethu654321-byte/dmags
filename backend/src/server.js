require("dotenv").config();
const { assertProductionEnv } = require("./config/assertProductionEnv");
assertProductionEnv();
const app = require("./app");
const connectDB = require("./config/db");
const { seedSubscriptionPlans, backfillCompanySlugs, ensureTrialDefaults } = require("./services/seedPlans");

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

    app.listen(PORT, () => {
      console.log(`TalentOS backend running on port ${PORT}`);
    });
  } catch (error) {
    console.error("Failed to bootstrap server:", error.message);
    process.exit(1);
  }
};

bootstrap();
