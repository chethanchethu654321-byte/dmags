const crypto = require("crypto");
const Company = require("../models/Company");
const { syncCompanyPlanFeatures, upsertPrimarySubscription } = require("../services/billingSync");
const { createPaidInvoice } = require("../services/invoiceService");

const verifyRazorpaySignature = (body, signature) => {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret || !signature) return false;
  try {
    const expected = crypto.createHmac("sha256", secret).update(body).digest("hex");
    const a = Buffer.from(expected, "utf8");
    const b = Buffer.from(String(signature), "utf8");
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
};

const handleRazorpayWebhook = async (req, res) => {
  const signature = req.headers["x-razorpay-signature"];
  const raw = req.body instanceof Buffer ? req.body.toString("utf8") : JSON.stringify(req.body);
  if (!verifyRazorpaySignature(raw, signature)) {
    return res.status(400).json({ message: "Invalid webhook signature" });
  }

  let payload;
  try {
    payload = typeof raw === "string" ? JSON.parse(raw) : req.body;
  } catch {
    return res.status(400).json({ message: "Invalid JSON" });
  }

  try {
    const event = payload.event;
    const entity = payload.payload?.subscription?.entity || payload.payload?.payment?.entity || payload.payload?.order?.entity;

    if (event === "subscription.activated" || event === "subscription.charged") {
      const notes = entity?.notes || {};
      const companyId = notes.companyId;
      const planSlug = notes.planSlug || "growth";
      if (!companyId) return res.json({ ok: true });
      await Company.findByIdAndUpdate(companyId, {
        razorpaySubscriptionId: entity.id,
        paymentProvider: "razorpay",
        subscriptionStatus: "active",
        paymentGraceUntil: null
      });
      await syncCompanyPlanFeatures(companyId, planSlug, { subscriptionStatus: "active" });
      await upsertPrimarySubscription({
        companyId,
        planSlug,
        provider: "razorpay",
        status: "active",
        externalCustomerId: entity.customer_id || "",
        externalSubscriptionId: entity.id,
        currentPeriodStart: entity.start_at ? new Date(entity.start_at * 1000) : new Date(),
        currentPeriodEnd: entity.end_at ? new Date(entity.end_at * 1000) : null
      });
    }

    if (event === "subscription.completed" || event === "subscription.cancelled") {
      const subEntity = payload.payload?.subscription?.entity;
      if (!subEntity) {
        /* payload shape may omit subscription on some events */
      } else {
      const notes = subEntity.notes || {};
      const companyId = notes.companyId;
      if (companyId) {
        await Company.findByIdAndUpdate(companyId, {
          subscriptionStatus: "canceled",
          paymentGraceUntil: null
        });
        await syncCompanyPlanFeatures(companyId, "suspended", { subscriptionStatus: "canceled" });
        await upsertPrimarySubscription({
          companyId,
          planSlug: "suspended",
          provider: "razorpay",
          status: "canceled",
          externalCustomerId: subEntity.customer_id || "",
          externalSubscriptionId: subEntity.id || "",
          currentPeriodStart: subEntity.start_at ? new Date(subEntity.start_at * 1000) : new Date(),
          currentPeriodEnd: subEntity.end_at ? new Date(subEntity.end_at * 1000) : null
        });
      }
      }
    }

    if (event === "invoice.paid" && payload.payload?.invoice?.entity) {
      const inv = payload.payload.invoice.entity;
      const notes = inv.notes || {};
      const companyId = notes.companyId;
      if (companyId && inv.amount_paid) {
        const company = await Company.findById(companyId).lean();
        const total = inv.amount_paid / 100;
        await createPaidInvoice({
          companyId,
          currency: (inv.currency || "INR").toUpperCase(),
          total,
          subtotal: total,
          tax: 0,
          lineItems: [{ description: "Subscription", quantity: 1, unitAmount: total, amount: total }],
          provider: "razorpay",
          externalId: inv.id,
          billingEmail: company?.billingEmail || "",
          skipPdf: true
        });
      }
    }
  } catch (e) {
    if (e && e.code === 11000) {
      return res.json({ ok: true, duplicate: true });
    }
    console.error("razorpay webhook error", e);
    return res.status(500).json({ message: e.message });
  }

  return res.json({ ok: true });
};

module.exports = { handleRazorpayWebhook };
