const crypto = require("crypto");
const WebhookEndpoint = require("../models/WebhookEndpoint");
const { logger } = require("../config/observability");

const sign = (secret, payload) => crypto.createHmac("sha256", secret).update(payload).digest("hex");

/**
 * Delivers an event to all matching active webhook endpoints for a tenant.
 * Fire-and-forget; failures are logged, never thrown into the caller.
 * In tests, set a custom sender via setSender() to capture deliveries.
 */
let sender = async (url, options) => {
  // Node 18+ global fetch. Kept internal so tests can inject a mock.
  return fetch(url, options);
};
const setSender = (fn) => {
  sender = fn;
};

const dispatchEvent = async ({ companyId, event, data }) => {
  try {
    const endpoints = await WebhookEndpoint.find({ companyId, active: true }).lean();
    const matching = endpoints.filter((e) => e.events.includes("*") || e.events.includes(event));
    await Promise.all(
      matching.map(async (ep) => {
        try {
          let body;
          const headers = { "Content-Type": "application/json" };
          if (ep.kind === "slack") {
            body = JSON.stringify({ text: `TalentOS: ${event} — ${summarize(data)}` });
          } else {
            const payload = JSON.stringify({ event, data, at: new Date().toISOString() });
            headers["X-TalentOS-Event"] = event;
            headers["X-TalentOS-Signature"] = sign(ep.secret, payload);
            body = payload;
          }
          const res = await sender(ep.url, { method: "POST", headers, body });
          await WebhookEndpoint.updateOne(
            { _id: ep._id },
            { $set: { lastStatus: res?.status ?? 0, lastDeliveredAt: new Date() } }
          );
        } catch (err) {
          logger.warn({ err: err.message, url: ep.url }, "Webhook delivery failed");
        }
      })
    );
  } catch (err) {
    logger.error({ err: err.message, event }, "Webhook dispatch error");
  }
};

const summarize = (data) => {
  if (!data || typeof data !== "object") return "";
  return Object.entries(data)
    .slice(0, 4)
    .map(([k, v]) => `${k}=${v}`)
    .join(", ");
};

module.exports = { dispatchEvent, setSender, sign };
