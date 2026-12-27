import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  FORM_NAME,
  FROM_ADDRESS,
  REPLY_TO,
  RESEND_EMAILS_URL,
  buildConfirmationEmail,
  buildNotifyEmail,
  handleSubmissionCreated,
  inquiryFromPayload,
} from "../netlify/functions/submission-created.mjs";

function sampleEvent(overrides = {}) {
  const { data: dataOverrides, ...payloadOverrides } = overrides;
  return {
    payload: {
      form_name: FORM_NAME,
      id: "sub_123",
      email: "owner@example.com",
      name: "Alex Rivera",
      data: {
        name: "Alex Rivera",
        business: "Rivera Bakery",
        email: "owner@example.com",
        phone: "555-0100",
        website: "facebook.com/riverabakery",
        request_type: "Free preview",
        message: "We need a simple site.",
        "form-name": FORM_NAME,
        ...dataOverrides,
      },
      ...payloadOverrides,
    },
  };
}

function mockLog() {
  return {
    logs: [],
    errors: [],
    log(message) {
      this.logs.push(String(message));
    },
    error(message) {
      this.errors.push(String(message));
    },
  };
}

describe("submission-created", () => {
  it("ignores submissions from other form names", async () => {
    const calls = [];
    const log = mockLog();
    const result = await handleSubmissionCreated(
      sampleEvent({ form_name: "contact" }),
      {
        env: { RESEND_API_KEY: "re_test_key" },
        fetchImpl: async (...args) => {
          calls.push(args);
          return new Response("{}", { status: 200 });
        },
        log,
      },
    );

    assert.equal(result.skipped, true);
    assert.equal(result.reason, "form_name");
    assert.equal(calls.length, 0);
    assert.match(log.logs.join("\n"), /ignoring form "contact"/);
  });

  it("skips cleanly when RESEND_API_KEY is missing", async () => {
    const calls = [];
    const log = mockLog();
    const result = await handleSubmissionCreated(sampleEvent(), {
      env: {},
      fetchImpl: async (...args) => {
        calls.push(args);
        return new Response("{}", { status: 200 });
      },
      log,
    });

    assert.equal(result.skipped, true);
    assert.equal(result.reason, "missing_api_key");
    assert.equal(calls.length, 0);
    assert.match(log.errors.join("\n"), /RESEND_API_KEY is not set/);
  });

  it("builds the expected Resend payload for businesses-inquiry", async () => {
    const calls = [];
    const log = mockLog();
    const inquiry = sampleEvent().payload;
    const expected = buildConfirmationEmail({
      email: "owner@example.com",
      name: "Alex Rivera",
    });

    const result = await handleSubmissionCreated(sampleEvent(), {
      env: { RESEND_API_KEY: "re_test_key" },
      fetchImpl: async (url, init) => {
        calls.push({ url, init });
        return new Response(JSON.stringify({ id: "email_123" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      },
      log,
    });

    assert.equal(result.ok, true);
    assert.equal(result.skipped, false);
    assert.equal(result.confirmation, true);
    assert.equal(result.notified, false);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, RESEND_EMAILS_URL);
    assert.equal(calls[0].init.method, "POST");
    assert.equal(calls[0].init.headers.Authorization, "Bearer re_test_key");
    assert.equal(calls[0].init.headers["Content-Type"], "application/json");
    assert.equal(calls[0].init.headers["Idempotency-Key"], "businesses-inquiry-confirm/sub_123");

    const payload = JSON.parse(calls[0].init.body);
    assert.deepEqual(payload, expected);
    assert.equal(payload.from, FROM_ADDRESS);
    assert.deepEqual(payload.to, ["owner@example.com"]);
    assert.equal(payload.reply_to, REPLY_TO);
    assert.match(payload.text, /Thank you for reaching out about a website for your business/);
    assert.match(payload.text, /Brendan received your note and will reply within 2 business days/);
    assert.match(payload.text, /brendan@everlight-digital.com/);
    assert.equal(inquiry.form_name, "businesses-inquiry");
  });

  it("reads the v2 /businesses form fields, including an optional message", async () => {
    const event = sampleEvent({
      data: {
        website: "Your website or Facebook page",
        request_type: "Care only",
        message: "",
      },
    });
    const inquiry = inquiryFromPayload(event.payload);

    assert.equal(inquiry.formName, "businesses-inquiry");
    assert.equal(inquiry.name, "Alex Rivera");
    assert.equal(inquiry.business, "Rivera Bakery");
    assert.equal(inquiry.email, "owner@example.com");
    assert.equal(inquiry.phone, "555-0100");
    assert.equal(inquiry.website, "Your website or Facebook page");
    assert.equal(inquiry.requestType, "Care only");
    assert.equal(inquiry.message, "");

    const notify = buildNotifyEmail(inquiry, "brendan@everlight-digital.com");
    assert.match(notify.text, /Website: Your website or Facebook page/);
    assert.match(notify.text, /Request type: Care only/);
    assert.match(notify.text, /Message:\n\(not provided\)/);

    const calls = [];
    const result = await handleSubmissionCreated(event, {
      env: { RESEND_API_KEY: "re_test_key" },
      fetchImpl: async (url, init) => {
        calls.push({ url, init });
        return new Response(JSON.stringify({ id: "email_optional" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      },
      log: mockLog(),
    });

    assert.equal(result.ok, true);
    assert.equal(result.skipped, false);
    assert.equal(result.confirmation, true);
    assert.equal(calls.length, 1);
  });
});
