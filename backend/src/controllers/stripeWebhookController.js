const Company = require("../models/Company");
const { syncCompanyPlanFeatures, upsertPrimarySubscription } = require("../services/billingSync");
const { createPaidInvoice } = require("../services/invoiceService");
const { fromStripeInvoice } = require("../services/stripeInvoiceAmounts");

const mapStripeStatus = (status) => {
  if (status === "active" || status === "trialing") return status;
  if (status === "past_due") return "past_due";
  if (status === "canceled" || status === "unpaid") return "canceled";
  return "incomplete";
};

const handleStripeWebhook = async (req, res) => {
  const secret = process.env.STRIPE_SECRET_KEY;
  const whSecret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret || !whSecret) {
    return res.status(503).send("Stripe webhooks not configured");
  }
  const stripe = require("stripe")(secret);
  let event;
  try {
    event = stripe.webhooks.constructEvent(req.body, req.headers["stripe-signature"], whSecret);
  } catch (err) {
    return res.status(400).send(`Webhook signature verification failed: ${err.message}`);
  }

  try {
    switch (event.type) {
      case "checkout.session.completed": {
        const session = event.data.object;
        if (session.mode !== "subscription") break;
        const companyId = session.metadata?.companyId;
        const planSlug = session.metadata?.planSlug;
        if (!companyId || !planSlug) break;

        const existing = await Company.findById(companyId).select("stripeSubscriptionId").lean();
        if (existing?.stripeSubscriptionId && String(existing.stripeSubscriptionId) === String(session.subscription)) {
          break;
        }

        await Company.findByIdAndUpdate(companyId, {
          $set: {
            stripeCustomerId: session.customer,
            stripeSubscriptionId: session.subscription,
            paymentProvider: "stripe",
            subscriptionStatus: "active",
            paymentGraceUntil: null
          }
        });
        await syncCompanyPlanFeatures(companyId, planSlug, { subscriptionStatus: "active" });
        const sub = await stripe.subscriptions.retrieve(session.subscription);
        await upsertPrimarySubscription({
          companyId,
          planSlug,
          provider: "stripe",
          status: mapStripeStatus(sub.status),
          externalCustomerId: String(session.customer),
          externalSubscriptionId: String(session.subscription),
          currentPeriodStart: new Date(sub.current_period_start * 1000),
          currentPeriodEnd: new Date(sub.current_period_end * 1000)
        });
        break;
      }
      case "customer.subscription.updated":
      case "customer.subscription.deleted": {
        const sub = event.data.object;
        let companyId = sub.metadata?.companyId;
        if (!companyId) {
          const doc = await Company.findOne({ stripeSubscriptionId: sub.id }).select("_id").lean();
          companyId = doc?._id?.toString();
        }
        if (!companyId) break;
        const planSlug = sub.metadata?.planSlug || "growth";
        const status = event.type.endsWith("deleted") ? "canceled" : mapStripeStatus(sub.status);

        const baseUpdate = {
          stripeSubscriptionId: sub.id,
          paymentProvider: "stripe",
          subscriptionStatus: status === "canceled" ? "canceled" : status === "past_due" ? "past_due" : "active",
          paymentGraceUntil: null
        };
        await Company.findByIdAndUpdate(companyId, { $set: baseUpdate });

        if (status === "canceled") {
          await syncCompanyPlanFeatures(companyId, "suspended", { subscriptionStatus: "canceled", paymentGraceUntil: null });
        } else {
          await syncCompanyPlanFeatures(companyId, planSlug, { subscriptionStatus: status });
        }
        await upsertPrimarySubscription({
          companyId,
          planSlug: status === "canceled" ? "suspended" : planSlug,
          provider: "stripe",
          status,
          externalCustomerId: String(sub.customer),
          externalSubscriptionId: sub.id,
          currentPeriodStart: new Date(sub.current_period_start * 1000),
          currentPeriodEnd: new Date(sub.current_period_end * 1000)
        });
        break;
      }
      case "invoice.paid": {
        const inv = event.data.object;
        if (!inv.subscription) break;
        const stripeSub = await stripe.subscriptions.retrieve(inv.subscription);
        const companyId = stripeSub.metadata?.companyId;
        if (!companyId) break;
        const company = await Company.findById(companyId).lean();
        const lines = (inv.lines?.data || []).map((l) => ({
          description: l.description || "Subscription",
          quantity: l.quantity || 1,
          unitAmount: (l.amount || 0) / 100 / (l.quantity || 1),
          amount: (l.amount || 0) / 100
        }));
        const { currency, subtotal, tax, total } = fromStripeInvoice(inv);
        if (total <= 0) break;
        await createPaidInvoice({
          companyId,
          currency,
          total,
          subtotal,
          tax,
          lineItems: lines.length ? lines : [{ description: "Subscription", quantity: 1, unitAmount: total, amount: total }],
          provider: "stripe",
          externalId: inv.id,
          billingEmail: inv.customer_email || company?.billingEmail || "",
          skipPdf: true
        });
        break;
      }
      default:
        break;
    }
  } catch (e) {
    if (e && e.code === 11000) {
      return res.json({ received: true, duplicate: true });
    }
    console.error("stripe webhook handler error", e);
    return res.status(500).json({ message: e.message });
  }

  return res.json({ received: true });
};

module.exports = { handleStripeWebhook };
