const crypto = require("crypto");
const request = require("supertest");
const app = require("../src/app");
const Company = require("../src/models/Company");
const Subscription = require("../src/models/Subscription");
const { connectTestDb, clearTestDb, closeTestDb } = require("./helpers/testDb");

const WEBHOOK_SECRET = "rzp-test-webhook-secret";

const signRazorpay = (body) => crypto.createHmac("sha256", WEBHOOK_SECRET).update(body).digest("hex");

const registerCompany = async () => {
  const res = await request(app).post("/api/auth/register-company-admin").send({
    companyName: "Hook Co",
    adminName: "Admin",
    email: "admin@hook.com",
    password: "Password123!"
  });
  expect(res.status).toBe(201);
  return res;
};

const postWebhook = (body, signature) =>
  request(app)
    .post("/api/billing/webhooks/razorpay")
    .set("Content-Type", "application/json")
    .set("x-razorpay-signature", signature)
    .send(body);

describe("Billing webhook suite (Razorpay)", () => {
  beforeAll(async () => {
    process.env.JWT_SECRET = "qa-secret";
    process.env.RAZORPAY_WEBHOOK_SECRET = WEBHOOK_SECRET;
    await connectTestDb();
  });

  afterEach(async () => {
    await clearTestDb();
  });

  afterAll(async () => {
    delete process.env.RAZORPAY_WEBHOOK_SECRET;
    await closeTestDb();
  });

  it("rejects webhooks with a missing or invalid signature", async () => {
    const body = JSON.stringify({ event: "subscription.activated", payload: {} });

    const missing = await request(app)
      .post("/api/billing/webhooks/razorpay")
      .set("Content-Type", "application/json")
      .send(body);
    expect(missing.status).toBe(400);

    const tampered = await postWebhook(body, signRazorpay(`${body} `));
    expect(tampered.status).toBe(400);
  });

  it("activates the subscription and unlocks plan features on subscription.activated", async () => {
    const reg = await registerCompany();
    const companyId = reg.body.user.companyId;

    const body = JSON.stringify({
      event: "subscription.activated",
      payload: {
        subscription: {
          entity: {
            id: "sub_test_123",
            customer_id: "cust_test_1",
            start_at: Math.floor(Date.now() / 1000),
            end_at: Math.floor(Date.now() / 1000) + 30 * 24 * 3600,
            notes: { companyId, planSlug: "growth" }
          }
        }
      }
    });

    const res = await postWebhook(body, signRazorpay(body));
    expect(res.status).toBe(200);

    const company = await Company.findById(companyId).lean();
    expect(company.subscriptionStatus).toBe("active");
    expect(company.planSlug).toBe("growth");
    expect(company.razorpaySubscriptionId).toBe("sub_test_123");
    expect(company.paymentProvider).toBe("razorpay");
    expect(company.planFeatures.ai).toBe(true);

    const sub = await Subscription.findOne({ companyId }).sort({ updatedAt: -1 }).lean();
    expect(sub.provider).toBe("razorpay");
    expect(sub.status).toBe("active");
    expect(sub.externalSubscriptionId).toBe("sub_test_123");
  });

  it("suspends the workspace on subscription.cancelled", async () => {
    const reg = await registerCompany();
    const companyId = reg.body.user.companyId;

    const body = JSON.stringify({
      event: "subscription.cancelled",
      payload: {
        subscription: {
          entity: {
            id: "sub_test_456",
            customer_id: "cust_test_1",
            notes: { companyId }
          }
        }
      }
    });

    const res = await postWebhook(body, signRazorpay(body));
    expect(res.status).toBe(200);

    const company = await Company.findById(companyId).lean();
    expect(company.subscriptionStatus).toBe("canceled");
    expect(company.planSlug).toBe("suspended");
    // Premium feature flags are off on the suspended plan seed.
    expect(company.planFeatures.ai).toBe(false);
  });

  it("keeps serving auth and billing routes while blocking the rest after cancellation", async () => {
    const reg = await registerCompany();
    const companyId = reg.body.user.companyId;
    const token = reg.body.token;

    const body = JSON.stringify({
      event: "subscription.cancelled",
      payload: {
        subscription: { entity: { id: "sub_test_789", notes: { companyId } } }
      }
    });
    await postWebhook(body, signRazorpay(body));

    const blocked = await request(app).get("/api/jobs").set({ Authorization: `Bearer ${token}` });
    expect(blocked.status).toBe(402);
    expect(blocked.body.code).toBe("SUBSCRIPTION_CANCELED");

    const profileStillReadable = await request(app)
      .get("/api/company/profile")
      .set({ Authorization: `Bearer ${token}` });
    expect(profileStillReadable.status).toBe(200);
  });
});
