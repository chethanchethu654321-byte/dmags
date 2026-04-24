const twilio = require("twilio");

const getClient = () => {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  if (!sid || !token) return null;
  return twilio(sid, token);
};

const isConfigured = () => Boolean(getClient() && process.env.TWILIO_WHATSAPP_FROM);

const sendWhatsApp = async ({ toE164, body }) => {
  const client = getClient();
  const from = process.env.TWILIO_WHATSAPP_FROM;
  if (!client || !from) {
    throw new Error("WhatsApp is not configured (set TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_WHATSAPP_FROM)");
  }
  const to = toE164.startsWith("whatsapp:") ? toE164 : `whatsapp:${toE164}`;
  await client.messages.create({
    from,
    to,
    body: String(body || "").slice(0, 1600)
  });
};

module.exports = { sendWhatsApp, isConfigured, getClient };
