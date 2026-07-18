const SubscriptionPlan = require("../models/SubscriptionPlan");
const Company = require("../models/Company");
const Invoice = require("../models/Invoice");
const { ensureInvoicePdf } = require("../services/invoiceService");
const { getUsageSummary } = require("../services/planLimits");

const PAYMENT_GRACE_MS = 72 * 60 * 60 * 1000;

const listPublicPlans = async (req, res) => {
  const plans = await SubscriptionPlan.find({ isPublic: true }).sort({ sortOrder: 1 }).lean();
  return res.json(
    plans.map((p) => ({
      slug: p.slug,
      name: p.name,
      description: p.description,
      priceMonthly: p.priceMonthly,
      currency: p.currency,
      features: p.features
    }))
  );
};

const getBillingState = async (req, res) => {
  const company = await Company.findById(req.user.companyId)
    .select(
      "name slug planSlug subscriptionStatus trialEndsAt paymentGraceUntil paymentProvider stripeCustomerId stripeSubscriptionId razorpaySubscriptionId onboardingCompletedAt billingEmail planFeatures"
    )
    .lean();
  const plans = await SubscriptionPlan.find({ isPublic: true }).sort({ sortOrder: 1 }).lean();
  const grace = company?.paymentGraceUntil && new Date(company.paymentGraceUntil).getTime() > Date.now();
  const trialStuck =
    company?.subscriptionStatus === "trialing" &&
    company?.trialEndsAt &&
    new Date(company.trialEndsAt).getTime() < Date.now() &&
    !company?.stripeSubscriptionId &&
    !company?.razorpaySubscriptionId &&
    !grace;
  return res.json({
    company,
    plans,
    meta: {
      billing: {
        paymentGraceActive: Boolean(grace),
        subscriptionSyncHint: trialStuck
          ? "If you just paid, wait for the payment webhook or refresh in a minute. A short grace period applies after starting checkout."
          : null
      }
    }
  });
};

const createStripeCheckout = async (req, res) => {
  const secret = process.env.STRIPE_SECRET_KEY;
  if (!secret) {
    return res.status(503).json({ message: "Stripe is not configured (STRIPE_SECRET_KEY missing)" });
  }
  const stripe = require("stripe")(secret);
  const { planSlug } = req.body;
  if (!planSlug) return res.status(400).json({ message: "planSlug is required" });

  const plan = await SubscriptionPlan.findOne({ slug: planSlug, isPublic: true }).lean();
  if (!plan || !plan.stripePriceId) {
    return res.status(422).json({
      message: "This plan is not purchasable via Stripe until STRIPE_PRICE_* env vars are set for your deployment."
    });
  }

  const appUrl = process.env.APP_PUBLIC_URL || "http://localhost:3000";
  const company = await Company.findById(req.user.companyId).lean();
  let customerId = company.stripeCustomerId;
  if (!customerId) {
    const customer = await stripe.customers.create({
      email: company.billingEmail || req.userDetail?.email,
      name: company.name,
      metadata: { companyId: String(company._id) }
    });
    customerId = customer.id;
    await Company.findByIdAndUpdate(company._id, { stripeCustomerId: customerId, paymentProvider: "stripe" });
  }

  const session = await stripe.checkout.sessions.create({
    mode: "subscription",
    customer: customerId,
    line_items: [{ price: plan.stripePriceId, quantity: 1 }],
    success_url: `${appUrl}/dashboard/billing?checkout=success`,
    cancel_url: `${appUrl}/dashboard/billing?checkout=cancel`,
    client_reference_id: String(company._id),
    subscription_data: {
      metadata: {
        companyId: String(company._id),
        planSlug: plan.slug
      }
    },
    metadata: {
      companyId: String(company._id),
      planSlug: plan.slug
    }
  });

  const graceUntil = new Date(Date.now() + PAYMENT_GRACE_MS);
  await Company.findByIdAndUpdate(company._id, { $set: { paymentGraceUntil: graceUntil } });

  return res.json({ url: session.url, sessionId: session.id, paymentGraceUntil: graceUntil });
};

const createStripePortal = async (req, res) => {
  const secret = process.env.STRIPE_SECRET_KEY;
  if (!secret) {
    return res.status(503).json({ message: "Stripe is not configured" });
  }
  const stripe = require("stripe")(secret);
  const company = await Company.findById(req.user.companyId).lean();
  if (!company.stripeCustomerId) {
    return res.status(400).json({ message: "No Stripe customer on file yet. Complete a subscription checkout first." });
  }
  const appUrl = process.env.APP_PUBLIC_URL || "http://localhost:3000";
  const session = await stripe.billingPortal.sessions.create({
    customer: company.stripeCustomerId,
    return_url: `${appUrl}/dashboard/billing`
  });
  return res.json({ url: session.url });
};

const createRazorpaySubscription = async (req, res) => {
  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!keyId || !keySecret) {
    return res.status(503).json({ message: "Razorpay is not configured (RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET missing)" });
  }
  const Razorpay = require("razorpay");
  const instance = new Razorpay({ key_id: keyId, key_secret: keySecret });

  const { planSlug } = req.body;
  if (!planSlug) return res.status(400).json({ message: "planSlug is required" });
  const plan = await SubscriptionPlan.findOne({ slug: planSlug, isPublic: true }).lean();
  if (!plan || !plan.razorpayPlanId) {
    return res.status(422).json({
      message: "This plan is not linked to a Razorpay plan ID. Set RAZORPAY_PLAN_* for your deployment."
    });
  }

  const company = await Company.findById(req.user.companyId).lean();
  const sub = await instance.subscriptions.create({
    plan_id: plan.razorpayPlanId,
    customer_notify: 1,
    total_count: 60,
    notes: {
      companyId: String(company._id),
      planSlug: plan.slug
    },
    notify_info: {
      notify_phone: company.whatsappBusinessNumber || undefined,
      notify_email: company.billingEmail || req.userDetail?.email || undefined
    }
  });

  const graceUntil = new Date(Date.now() + PAYMENT_GRACE_MS);
  await Company.findByIdAndUpdate(company._id, {
    $set: {
      razorpaySubscriptionId: sub.id,
      paymentProvider: "razorpay",
      paymentGraceUntil: graceUntil
    }
  });

  return res.json({
    razorpaySubscriptionId: sub.id,
    status: sub.status,
    short_url: sub.short_url,
    keyId,
    paymentGraceUntil: graceUntil
  });
};

const listInvoices = async (req, res) => {
  const page = Math.max(Number(req.query.page) || 1, 1);
  const limit = Math.min(Math.max(Number(req.query.limit) || 20, 1), 100);
  const skip = (page - 1) * limit;
  const [items, total] = await Promise.all([
    Invoice.find({ companyId: req.user.companyId })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .select("number currency subtotal tax total status provider paidAt createdAt externalId")
      .lean(),
    Invoice.countDocuments({ companyId: req.user.companyId })
  ]);
  return res.json({ items, page, limit, total });
};

const downloadInvoicePdf = async (req, res) => {
  const inv = await Invoice.findOne({ _id: req.params.id, companyId: req.user.companyId });
  if (!inv) return res.status(404).json({ message: "Invoice not found" });
  await ensureInvoicePdf(inv);
  const buf = inv.pdfBuffer;
  if (!buf || !buf.length) {
    return res.status(404).json({ message: "PDF not available for this invoice" });
  }
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="${inv.number}.pdf"`);
  return res.send(Buffer.isBuffer(buf) ? buf : Buffer.from(buf));
};

/** Current usage vs numeric plan limits (limit null = unlimited). */
const getUsage = async (req, res) => {
  const usage = await getUsageSummary(req.tenantCompany);
  return res.json({ planSlug: req.tenantCompany.planSlug, usage });
};

module.exports = {
  listPublicPlans,
  getBillingState,
  createStripeCheckout,
  createStripePortal,
  createRazorpaySubscription,
  listInvoices,
  downloadInvoicePdf,
  getUsage
};
