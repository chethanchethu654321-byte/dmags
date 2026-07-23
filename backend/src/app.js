const express = require("express");
const cors = require("cors");
const morgan = require("morgan");
const cookieParser = require("cookie-parser");
const mongoose = require("mongoose");
const { logger, initSentry, captureException } = require("./config/observability");
const { getCorsOptions, helmetMiddleware, writeLimiter } = require("./middlewares/configureSecurity");
const optionalJwt = require("./middlewares/optionalJwt");
const verifyOrigin = require("./middlewares/verifyOrigin");
const activityLogger = require("./middlewares/activityLogger");
const asyncHandler = require("./middlewares/asyncHandler");
const { handleStripeWebhook } = require("./controllers/stripeWebhookController");
const { handleRazorpayWebhook } = require("./controllers/razorpayWebhookController");

const authRoutes = require("./routes/authRoutes");
const companyRoutes = require("./routes/companyRoutes");
const billingRoutes = require("./routes/billingRoutes");
const auditRoutes = require("./routes/auditRoutes");
const integrationsRoutes = require("./routes/integrationsRoutes");
const jobRoutes = require("./routes/jobRoutes");
const candidateRoutes = require("./routes/candidateRoutes");
const pipelineRoutes = require("./routes/pipelineRoutes");
const employeeRoutes = require("./routes/employeeRoutes");
const attendanceRoutes = require("./routes/attendanceRoutes");
const leaveRoutes = require("./routes/leaveRoutes");
const payrollRoutes = require("./routes/payrollRoutes");
const aiRoutes = require("./routes/aiRoutes");
const interviewRoutes = require("./routes/interviewRoutes");
const offerRoutes = require("./routes/offerRoutes");
const reimbursementRoutes = require("./routes/reimbursementRoutes");
const holidayRoutes = require("./routes/holidayRoutes");
const shiftRoutes = require("./routes/shiftRoutes");
const policyRoutes = require("./routes/policyRoutes");
const payrollAdvancedRoutes = require("./routes/payrollAdvancedRoutes");
const performanceRoutes = require("./routes/performanceRoutes");
const analyticsRoutes = require("./routes/analyticsRoutes");
const platformRoutes = require("./routes/platformRoutes");
const searchRoutes = require("./routes/searchRoutes");
const documentRoutes = require("./routes/documentRoutes");
const onboardingRoutes = require("./routes/onboardingRoutes");
const statutoryPayrollRoutes = require("./routes/statutoryPayrollRoutes");
const staffingRoutes = require("./routes/staffingRoutes");
const reportsRoutes = require("./routes/reportsRoutes");
const notificationRoutes = require("./routes/notificationRoutes");
const developerRoutes = require("./routes/developerRoutes");
const publicApiRoutes = require("./routes/publicApiRoutes");
const scimRoutes = require("./routes/scimRoutes");
const approvalRoutes = require("./routes/approvalRoutes");

initSentry();

const app = express();

app.use(helmetMiddleware);
app.use(cors(getCorsOptions()));
app.use(cookieParser());

app.post(
  "/api/billing/webhooks/stripe",
  express.raw({ type: "application/json" }),
  asyncHandler(handleStripeWebhook)
);
app.post(
  "/api/billing/webhooks/razorpay",
  express.raw({ type: "application/json" }),
  asyncHandler(handleRazorpayWebhook)
);

app.use(express.json({ limit: "2mb" }));
app.use(optionalJwt);
app.use(activityLogger);

if (process.env.NODE_ENV === "production") {
  // Structured JSON request logs in production (parseable by Render/Datadog/etc.).
  const pinoHttp = require("pino-http");
  app.use(
    pinoHttp({
      logger,
      autoLogging: { ignore: (req) => req.url === "/health" }
    })
  );
} else if (process.env.NODE_ENV !== "test") {
  app.use(morgan("dev"));
}

app.get("/", (req, res) =>
  res.json({
    service: "TalentOS API",
    status: "running",
    healthCheck: "/health",
    hint: "All application routes are under /api (e.g. POST /api/auth/login). Deploy the Next.js app separately (e.g. Vercel) for the website."
  })
);
// Liveness: is the process up? Cheap, never touches dependencies — used by the
// orchestrator to decide whether to restart the container.
app.get("/health", (req, res) => res.json({ status: "ok", uptimeSeconds: Math.round(process.uptime()) }));

// Readiness: can we serve traffic? Checks the DB (required) and reports optional
// dependencies. 503 pulls the instance out of the load balancer without a restart.
app.get("/ready", (req, res) => {
  const dbOk = mongoose.connection.readyState === 1;
  const checks = {
    db: dbOk ? "connected" : "disconnected",
    redis: process.env.REDIS_URL ? "configured" : "not_configured",
    smtp: process.env.SMTP_HOST ? "configured" : "not_configured"
  };
  return res.status(dbOk ? 200 : 503).json({
    status: dbOk ? "ready" : "not_ready",
    checks,
    uptimeSeconds: Math.round(process.uptime())
  });
});

// CSRF/origin defense on all mutating API routes (after webhook mounts above,
// which are external POSTs that carry no cookie).
app.use("/api", verifyOrigin);
// Coarse per-client write throttle (DoS backstop) on all mutating API traffic.
app.use("/api", writeLimiter);

app.use("/api/auth", authRoutes);
app.use("/api/billing", billingRoutes);
app.use("/api/audit", auditRoutes);
app.use("/api/integrations", integrationsRoutes);
app.use("/api/company", companyRoutes);
app.use("/api/jobs", jobRoutes);
app.use("/api/candidates", candidateRoutes);
app.use("/api/pipeline", pipelineRoutes);
app.use("/api/employees", employeeRoutes);
app.use("/api/attendance", attendanceRoutes);
app.use("/api/leaves", leaveRoutes);
app.use("/api/payroll", payrollRoutes);
app.use("/api/ai", aiRoutes);
app.use("/api/interviews", interviewRoutes);
app.use("/api/offers", offerRoutes);
app.use("/api/reimbursements", reimbursementRoutes);
app.use("/api/holidays", holidayRoutes);
app.use("/api/shifts", shiftRoutes);
app.use("/api/policies", policyRoutes);
app.use("/api/payroll-advanced", payrollAdvancedRoutes);
app.use("/api/performance", performanceRoutes);
app.use("/api/analytics", analyticsRoutes);
app.use("/api/platform", platformRoutes);
app.use("/api/search", searchRoutes);
app.use("/api/documents", documentRoutes);
app.use("/api/onboarding", onboardingRoutes);
app.use("/api/payroll/statutory", statutoryPayrollRoutes);
app.use("/api/staffing", staffingRoutes);
app.use("/api/reports", reportsRoutes);
app.use("/api/notifications", notificationRoutes);
app.use("/api/developer", developerRoutes);
app.use("/api/v1", publicApiRoutes);
app.use("/scim/v2", scimRoutes);
app.use("/api/approvals", approvalRoutes);

app.use((req, res) => {
  return res.status(404).json({ message: "Route not found" });
});

app.use((err, req, res, next) => {
  // body-parser rejects malformed/oversized bodies with a tagged SyntaxError.
  // Without this the request falls through to the 500 branch, reporting a client
  // mistake as a server fault and polluting error monitoring (QA-001).
  if (err.type === "entity.parse.failed" || (err instanceof SyntaxError && "body" in err)) {
    return res.status(400).json({ message: "Malformed JSON in request body" });
  }
  if (err.type === "entity.too.large") {
    return res.status(413).json({ message: "Request body is too large" });
  }
  if (err.name === "CastError") {
    return res.status(400).json({ message: "Invalid identifier format" });
  }
  // Mongoose schema validation and any stray Zod error → 400 with field detail,
  // instead of a misleading 500 (TOS-009).
  if (err.name === "ValidationError" && err.errors) {
    return res.status(400).json({
      message: "Validation failed",
      errors: Object.values(err.errors).map((e) => ({ path: e.path, message: e.message }))
    });
  }
  if (err.name === "ZodError" && Array.isArray(err.issues)) {
    return res.status(400).json({
      message: "Validation failed",
      errors: err.issues.map((i) => ({ path: i.path.join("."), message: i.message }))
    });
  }
  if (err.name === "MulterError") {
    const status = err.code === "LIMIT_FILE_SIZE" ? 413 : 400;
    return res.status(status).json({
      message: err.code === "LIMIT_FILE_SIZE" ? "File is too large (max 5 MB)" : `Upload error: ${err.message}`
    });
  }
  if (err.code === 11000) {
    return res.status(409).json({ message: "Duplicate record constraint violation" });
  }
  logger.error(
    { err, method: req.method, path: (req.originalUrl || req.url || "").split("?")[0] },
    "Unhandled request error"
  );
  captureException(err, {
    method: req.method,
    path: (req.originalUrl || req.url || "").split("?")[0],
    companyId: req.user ? req.user.companyId : undefined
  });
  return res.status(500).json({ message: "Internal server error" });
});

module.exports = app;
