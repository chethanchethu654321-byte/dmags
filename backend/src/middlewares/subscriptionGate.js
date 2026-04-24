/**
 * Returns a non-null block reason when the workspace must not use the product
 * until billing is resolved (canceled, trial ended without subscription, past_due).
 */
const getPaymentBlockReason = (company) => {
  if (!company) return null;

  const graceActive = company.paymentGraceUntil && new Date(company.paymentGraceUntil).getTime() > Date.now();

  const trialEnded =
    company.subscriptionStatus === "trialing" &&
    company.trialEndsAt &&
    new Date(company.trialEndsAt).getTime() < Date.now() &&
    !company.stripeSubscriptionId &&
    !company.razorpaySubscriptionId &&
    !graceActive;

  if (company.subscriptionStatus === "canceled") {
    return "SUBSCRIPTION_CANCELED";
  }
  if (trialEnded) {
    return "TRIAL_ENDED";
  }
  if (company.subscriptionStatus === "past_due") {
    return "PAYMENT_PAST_DUE";
  }
  return null;
};

const blockPayload = (reason) => {
  if (reason === "SUBSCRIPTION_CANCELED") {
    return {
      code: "SUBSCRIPTION_CANCELED",
      message: "This workspace subscription is canceled. Renew billing to continue."
    };
  }
  if (reason === "TRIAL_ENDED") {
    return {
      code: "TRIAL_ENDED",
      message: "Your trial has ended. Choose a plan under Billing to continue using TalentOS."
    };
  }
  return {
    code: "PAYMENT_PAST_DUE",
    message: "Payment is past due. Update your payment method in Billing."
  };
};

/**
 * Paths that must stay reachable while billing is blocked (auth, billing flows, minimal company read).
 */
const isSubscriptionExemptPath = (method, path) => {
  if (path.startsWith("/api/auth")) return true;
  if (path.startsWith("/api/billing")) return true;
  if (method === "GET" && path === "/api/company/profile") return true;
  return false;
};

/**
 * Blocks mutating and sensitive read traffic when subscription/trial/payment state requires it.
 */
const evaluateSubscriptionBlock = (company, method, path) => {
  if (!company) return null;
  if (isSubscriptionExemptPath(method, path)) return null;

  const reason = getPaymentBlockReason(company);
  if (!reason) return null;

  return {
    status: 402,
    payload: blockPayload(reason)
  };
};

module.exports = { evaluateSubscriptionBlock };
