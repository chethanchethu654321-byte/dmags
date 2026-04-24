/**
 * Normalize Stripe Invoice amounts (minor units → major) for internal records.
 * Prefers Stripe-reported subtotal/tax; reconciles minor rounding against amount_paid.
 */
const fromStripeInvoice = (inv) => {
  const currency = (inv.currency || "usd").toUpperCase();
  const amountPaidCents = inv.amount_paid ?? inv.total ?? 0;
  const total = Math.round(Number(amountPaidCents) / 100 * 100) / 100;

  let subtotalCents = inv.subtotal ?? 0;
  if (!subtotalCents && Array.isArray(inv.lines?.data) && inv.lines.data.length) {
    subtotalCents = inv.lines.data.reduce((sum, line) => sum + (Number(line.amount) || 0), 0);
  }

  let taxCents = 0;
  if (typeof inv.tax === "number") taxCents = inv.tax;
  else if (Array.isArray(inv.total_tax_amounts)) {
    taxCents = inv.total_tax_amounts.reduce((s, t) => s + (Number(t.amount) || 0), 0);
  }

  let subtotal = Math.round(Number(subtotalCents) / 100 * 100) / 100;
  let tax = Math.round(Number(taxCents) / 100 * 100) / 100;

  const recomputedTax = Math.max(0, Math.round((total - subtotal) * 100) / 100);
  if (Math.abs(total - (subtotal + tax)) > 0.02) {
    tax = recomputedTax;
  }

  return { currency, subtotal, tax, total };
};

module.exports = { fromStripeInvoice };
