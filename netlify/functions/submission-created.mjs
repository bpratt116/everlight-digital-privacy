/**
 * Netlify form-submission hook.
 * Fires for verified submissions. Sends a Resend confirmation only for
 * the /businesses inquiry form (Privacy Policy §17).
 */

export const FORM_NAME = "businesses-inquiry";
export const FROM_ADDRESS = "Everlight Digital <hello@updates.everlight-digital.com>";
export const REPLY_TO = "brendan@everlight-digital.com";
export const RESEND_EMAILS_URL = "https://api.resend.com/emails";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function readEnv(name, env = process.env) {
  const fromProcess = env?.[name];
  if (typeof fromProcess === "string" && fromProcess.trim()) {
    return fromProcess.trim();
  }
  try {
    const fromNetlify = globalThis.Netlify?.env?.get?.(name);
    if (typeof fromNetlify === "string" && fromNetlify.trim()) {
      return fromNetlify.trim();
    }
  } catch {
    // Netlify.env is unavailable in local unit tests.
  }
  return "";
}

export function parseSubmissionBody(body) {
  if (!body || typeof body !== "object") return {};
  if (body.payload && typeof body.payload === "object") return body.payload;
  return body;
}

export function inquiryFromPayload(payload) {
  const data = payload?.data && typeof payload.data === "object" ? payload.data : {};
  const email = String(data.email || payload?.email || "").trim();
  return {
    formName: payload?.form_name || "",
    id: payload?.id || payload?.number || "",
    email,
    name: String(data.name || payload?.name || "").trim(),
    business: String(data.business || "").trim(),
    phone: String(data.phone || "").trim(),
    website: String(data.website || "").trim(),
    requestType: String(data.request_type || "").trim(),
    message: String(data.message || "").trim(),
  };
}

export function isValidEmail(value) {
  return EMAIL_RE.test(String(value || "").trim());
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function buildConfirmationEmail(inquiry) {
  const greeting = inquiry.name ? `Hi ${inquiry.name},` : "Hi,";
  const text = [
    greeting,
    "",
    "Thank you for reaching out about a website for your business.",
    "",
    "Brendan received your note and will reply within 2 business days.",
    "",
    `If you want to add anything, reply to this email or write to ${REPLY_TO}.`,
    "",
    "Everlight Digital",
  ].join("\n");

  const htmlGreeting = inquiry.name ? `Hi ${escapeHtml(inquiry.name)},` : "Hi,";
  const html = [
    `<p>${htmlGreeting}</p>`,
    "<p>Thank you for reaching out about a website for your business.</p>",
    "<p>Brendan received your note and will reply within 2 business days.</p>",
    `<p>If you want to add anything, reply to this email or write to <a href="mailto:${REPLY_TO}">${REPLY_TO}</a>.</p>`,
    "<p>Everlight Digital</p>",
  ].join("");

  return {
    from: FROM_ADDRESS,
    to: [inquiry.email],
    reply_to: REPLY_TO,
    subject: "We received your website inquiry",
    text,
    html,
  };
}

export function buildNotifyEmail(inquiry, notifyTo) {
  const lines = [
    "A new /businesses inquiry was submitted.",
    "",
    `Name: ${inquiry.name || "(not provided)"}`,
    `Business: ${inquiry.business || "(not provided)"}`,
    `Email: ${inquiry.email || "(not provided)"}`,
    `Phone: ${inquiry.phone || "(not provided)"}`,
    `Website: ${inquiry.website || "(not provided)"}`,
    `Request type: ${inquiry.requestType || "(not provided)"}`,
    "",
    "Message:",
    inquiry.message || "(not provided)",
  ];
  const text = lines.join("\n");
  const html = `<pre style="font: inherit; white-space: pre-wrap;">${escapeHtml(text)}</pre>`;

  return {
    from: FROM_ADDRESS,
    to: [notifyTo],
    reply_to: inquiry.email && isValidEmail(inquiry.email) ? inquiry.email : REPLY_TO,
    subject: `New /businesses inquiry from ${inquiry.name || inquiry.email || "the website"}`,
    text,
    html,
  };
}

export async function sendResendEmail({ apiKey, payload, fetchImpl = fetch, idempotencyKey }) {
  const headers = {
    Authorization: `Bearer ${apiKey}`,
    "Content-Type": "application/json",
  };
  if (idempotencyKey) headers["Idempotency-Key"] = idempotencyKey;

  const response = await fetchImpl(RESEND_EMAILS_URL, {
    method: "POST",
    headers,
    body: JSON.stringify(payload),
  });

  const raw = await response.text();
  let parsed = null;
  try {
    parsed = raw ? JSON.parse(raw) : null;
  } catch {
    parsed = { raw };
  }

  if (!response.ok) {
    const detail = parsed?.message || parsed?.error || raw || response.statusText;
    const error = new Error(`Resend request failed (${response.status}): ${detail}`);
    error.status = response.status;
    error.body = parsed;
    throw error;
  }

  return parsed;
}

export async function handleSubmissionCreated(body, options = {}) {
  const env = options.env || process.env;
  const fetchImpl = options.fetchImpl || fetch;
  const log = options.log || console;
  const payload = parseSubmissionBody(body);

  if (payload.form_name !== FORM_NAME) {
    log.log(
      `submission-created: ignoring form "${payload.form_name || "(missing)"}"; only ${FORM_NAME} sends a confirmation email.`,
    );
    return { ok: true, skipped: true, reason: "form_name" };
  }

  const inquiry = inquiryFromPayload(payload);
  const apiKey = readEnv("RESEND_API_KEY", env);
  if (!apiKey) {
    log.error(
      "submission-created: RESEND_API_KEY is not set. Skipping the confirmation email. Set RESEND_API_KEY in Netlify environment variables (Functions scope) and redeploy.",
    );
    return { ok: true, skipped: true, reason: "missing_api_key" };
  }

  if (!isValidEmail(inquiry.email)) {
    log.error("submission-created: businesses-inquiry is missing a valid email address; skipping confirmation.");
    return { ok: true, skipped: true, reason: "missing_email" };
  }

  const confirmation = buildConfirmationEmail(inquiry);
  const confirmationId = inquiry.id ? `businesses-inquiry-confirm/${inquiry.id}` : undefined;

  try {
    const sent = await sendResendEmail({
      apiKey,
      payload: confirmation,
      fetchImpl,
      idempotencyKey: confirmationId,
    });
    log.log(`submission-created: confirmation email sent to ${inquiry.email}${sent?.id ? ` (${sent.id})` : ""}.`);
  } catch (error) {
    log.error(`submission-created: failed to send confirmation email: ${error.message}`);
    throw error;
  }

  const notifyTo = readEnv("NOTIFY_EMAIL", env);
  if (!notifyTo) {
    log.log(
      "submission-created: NOTIFY_EMAIL is not set; skipping the owner notification copy. Set NOTIFY_EMAIL (for example brendan@everlight-digital.com) to receive a Resend copy of each inquiry.",
    );
    return { ok: true, skipped: false, confirmation: true, notified: false };
  }

  if (!isValidEmail(notifyTo)) {
    log.error(`submission-created: NOTIFY_EMAIL is set but is not a valid email address; skipping owner notification.`);
    return { ok: true, skipped: false, confirmation: true, notified: false };
  }

  try {
    const notifyPayload = buildNotifyEmail(inquiry, notifyTo);
    const notifyId = inquiry.id ? `businesses-inquiry-notify/${inquiry.id}` : undefined;
    const sent = await sendResendEmail({
      apiKey,
      payload: notifyPayload,
      fetchImpl,
      idempotencyKey: notifyId,
    });
    log.log(`submission-created: owner notification sent to ${notifyTo}${sent?.id ? ` (${sent.id})` : ""}.`);
    return { ok: true, skipped: false, confirmation: true, notified: true };
  } catch (error) {
    log.error(`submission-created: confirmation sent, but owner notification failed: ${error.message}`);
    return { ok: true, skipped: false, confirmation: true, notified: false, notifyError: error.message };
  }
}

export default async (req) => {
  let body = {};
  try {
    body = await req.json();
  } catch (error) {
    console.error(`submission-created: could not parse event body: ${error.message}`);
    return new Response("ignored", { status: 200 });
  }

  try {
    await handleSubmissionCreated(body);
  } catch (error) {
    console.error(`submission-created: ${error.message}`);
    return new Response("error", { status: 500 });
  }

  return new Response("ok", { status: 200 });
};
