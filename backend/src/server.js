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
    app.listen(PORT, () => {
      console.log(`TalentOS backend running on port ${PORT}`);
    });
  } catch (error) {
    console.error("Failed to bootstrap server:", error.message);
    process.exit(1);
  }
};

bootstrap();
