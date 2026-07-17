const pino = require("pino");

/**
 * Structured logger. LOG_LEVEL controls verbosity (default "info").
 * In tests we stay silent so Jest output remains readable.
 */
const logger = pino({
  level: process.env.LOG_LEVEL || (process.env.NODE_ENV === "test" ? "silent" : "info"),
  base: { service: "talentos-api" },
  redact: {
    paths: ["req.headers.authorization", "req.headers.cookie", "res.headers['set-cookie']"],
    censor: "[redacted]"
  }
});

let sentry = null;

/**
 * Initializes Sentry only when SENTRY_DSN is set, so the app runs fine without it.
 * Call before routes are attached.
 */
const initSentry = () => {
  const dsn = (process.env.SENTRY_DSN || "").trim();
  if (!dsn) return null;
  try {
    // eslint-disable-next-line global-require
    const Sentry = require("@sentry/node");
    Sentry.init({
      dsn,
      environment: process.env.NODE_ENV || "development",
      tracesSampleRate: Number(process.env.SENTRY_TRACES_SAMPLE_RATE) || 0
    });
    sentry = Sentry;
    logger.info("Sentry error reporting enabled");
    return Sentry;
  } catch (error) {
    logger.warn({ err: error.message }, "Sentry init failed; continuing without it");
    return null;
  }
};

const captureException = (error, context) => {
  if (!sentry) return;
  try {
    sentry.captureException(error, context ? { extra: context } : undefined);
  } catch {
    /* never let telemetry break a request */
  }
};

module.exports = { logger, initSentry, captureException };
