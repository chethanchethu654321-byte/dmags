/**
 * Blocks sensitive actions by unverified users (TOS-019). Opt-in: only enforces
 * when REQUIRE_EMAIL_VERIFICATION is truthy, so existing deployments (and tests)
 * are unaffected until an operator turns it on. Must run after `auth`.
 */
const enabled = () => {
  const v = String(process.env.REQUIRE_EMAIL_VERIFICATION || "").toLowerCase();
  return v === "1" || v === "true" || v === "yes";
};

const requireVerifiedEmail = (req, res, next) => {
  if (!enabled()) return next();
  if (req.user && req.user.emailVerified) return next();
  return res.status(403).json({
    code: "EMAIL_NOT_VERIFIED",
    message: "Verify your email address to perform this action. Check your inbox or resend the verification email."
  });
};

module.exports = requireVerifiedEmail;
