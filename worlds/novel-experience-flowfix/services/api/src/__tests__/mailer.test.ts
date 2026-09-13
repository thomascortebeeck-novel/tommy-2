/**
 * Mailer transport tests (J4, spec D6).
 *
 * MAIL_TRANSPORT=capture must INSERT the rendered email into email_outbox
 * (append-only) instead of any network call; 'none' and the legacy
 * missing-key path stay no-ops; 'resend'/unset+key hit the Resend fetch.
 * @novel/db is mocked — no live Postgres; fetch is stubbed — no network.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("@novel/db", () => ({
  query: vi.fn(),
  withTransaction: vi.fn(),
  getPool: vi.fn(),
  closePool: vi.fn(),
  fixtures: {},
}));

import { query } from "@novel/db";
import { sendEmail, type MailParams } from "../lib/mailer.js";

const mockQuery = query as ReturnType<typeof vi.fn>;

const ENV_KEYS = [
  "MAIL_TRANSPORT",
  "RESEND_API_KEY",
  "EMAIL_PROVIDER",
  "RESEND_FROM",
  "E2E_TEST_MODE",
] as const;
const savedEnv: Record<string, string | undefined> = {};

const fetchMock = vi.fn();

const params: MailParams = {
  to: "partner@example.test",
  subject: "Availability request",
  html: "<p>Hi there</p>",
  text: "Hi there",
};

beforeEach(() => {
  for (const k of ENV_KEYS) {
    savedEnv[k] = process.env[k];
    delete process.env[k];
  }
  mockQuery.mockReset().mockResolvedValue({ rows: [] });
  fetchMock.mockReset().mockResolvedValue({ ok: true, text: async () => "" });
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  for (const k of ENV_KEYS) {
    if (savedEnv[k] === undefined) delete process.env[k];
    else process.env[k] = savedEnv[k];
  }
  vi.unstubAllGlobals();
});

describe("sendEmail — MAIL_TRANSPORT=capture", () => {
  it("inserts the rendered email into email_outbox with all fields, no network", async () => {
    process.env["MAIL_TRANSPORT"] = "capture";

    await sendEmail({
      ...params,
      bookingId: 42,
      templateId: "partner_outreach_email",
    });

    expect(fetchMock).not.toHaveBeenCalled();
    expect(mockQuery).toHaveBeenCalledTimes(1);
    const [sql, values] = mockQuery.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain("INSERT INTO email_outbox");
    expect(sql).toContain("booking_id, to_email, subject, html, template_id");
    expect(values).toEqual([
      42,
      "partner@example.test",
      "Availability request",
      "<p>Hi there</p>",
      "partner_outreach_email",
    ]);
  });

  it("captures with NULL booking_id/template_id when the caller omits them", async () => {
    process.env["MAIL_TRANSPORT"] = "capture";

    await sendEmail(params);

    expect(fetchMock).not.toHaveBeenCalled();
    const [, values] = mockQuery.mock.calls[0] as [string, unknown[]];
    expect(values).toEqual([
      null,
      "partner@example.test",
      "Availability request",
      "<p>Hi there</p>",
      null,
    ]);
  });

  it("captures even when RESEND_API_KEY is configured (capture wins)", async () => {
    process.env["MAIL_TRANSPORT"] = "capture";
    process.env["RESEND_API_KEY"] = "re_live_key";

    await sendEmail(params);

    expect(fetchMock).not.toHaveBeenCalled();
    expect(mockQuery).toHaveBeenCalledTimes(1);
  });
});

describe("sendEmail — MAIL_TRANSPORT=none", () => {
  it("is a no-op even with a key configured", async () => {
    process.env["MAIL_TRANSPORT"] = "none";
    process.env["RESEND_API_KEY"] = "re_live_key";

    await sendEmail(params);

    expect(fetchMock).not.toHaveBeenCalled();
    expect(mockQuery).not.toHaveBeenCalled();
  });
});

describe("sendEmail — legacy behavior unchanged (MAIL_TRANSPORT unset)", () => {
  it("no-ops when RESEND_API_KEY is absent (CI / tests)", async () => {
    await sendEmail(params);

    expect(fetchMock).not.toHaveBeenCalled();
    expect(mockQuery).not.toHaveBeenCalled();
  });

  it("no-ops when EMAIL_PROVIDER=null even with a key", async () => {
    process.env["EMAIL_PROVIDER"] = "null";
    process.env["RESEND_API_KEY"] = "re_live_key";

    await sendEmail(params);

    expect(fetchMock).not.toHaveBeenCalled();
    expect(mockQuery).not.toHaveBeenCalled();
  });

  it("sends via Resend when a key is present", async () => {
    process.env["RESEND_API_KEY"] = "re_live_key";

    await sendEmail(params);

    expect(mockQuery).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.resend.com/emails");
    const body = JSON.parse(String(init.body)) as Record<string, unknown>;
    expect(body["to"]).toEqual(["partner@example.test"]);
    expect(body["subject"]).toBe("Availability request");
  });
});

describe("sendEmail — E2E_TEST_MODE=1 transport cascade (J7, spec D8)", () => {
  it("defaults to capture WITHOUT MAIL_TRANSPORT set", async () => {
    process.env["E2E_TEST_MODE"] = "1";

    await sendEmail(params);

    expect(fetchMock).not.toHaveBeenCalled();
    expect(mockQuery).toHaveBeenCalledTimes(1);
    const [sql] = mockQuery.mock.calls[0] as [string];
    expect(sql).toContain("INSERT INTO email_outbox");
  });

  it("captures even when a Resend key is configured (test mode wins over creds)", async () => {
    process.env["E2E_TEST_MODE"] = "1";
    process.env["RESEND_API_KEY"] = "re_live_key";

    await sendEmail(params);

    expect(fetchMock).not.toHaveBeenCalled();
    expect(mockQuery).toHaveBeenCalledTimes(1);
  });

  it("FORCES MAIL_TRANSPORT=resend to capture with a loud warning — never a real send", async () => {
    process.env["E2E_TEST_MODE"] = "1";
    process.env["MAIL_TRANSPORT"] = "resend";
    process.env["RESEND_API_KEY"] = "re_live_key";
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    await sendEmail(params);

    expect(fetchMock).not.toHaveBeenCalled();
    expect(mockQuery).toHaveBeenCalledTimes(1);
    const warned = warn.mock.calls.map((c) => String(c[0])).join("\n");
    expect(warned).toContain("MAIL_TRANSPORT=resend");
    expect(warned).toContain("forcing capture");
    warn.mockRestore();
  });

  it("explicit MAIL_TRANSPORT=none still wins in test mode", async () => {
    process.env["E2E_TEST_MODE"] = "1";
    process.env["MAIL_TRANSPORT"] = "none";

    await sendEmail(params);

    expect(fetchMock).not.toHaveBeenCalled();
    expect(mockQuery).not.toHaveBeenCalled();
  });

  it("hard refusal: NODE_ENV=production ignores the flag (legacy no-op path)", async () => {
    const savedNodeEnv = process.env["NODE_ENV"];
    process.env["NODE_ENV"] = "production";
    process.env["E2E_TEST_MODE"] = "1";
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      await sendEmail(params);

      // No key configured → legacy no-op; crucially NOT the capture insert,
      // proving isE2ETestMode() refused in production.
      expect(fetchMock).not.toHaveBeenCalled();
      expect(mockQuery).not.toHaveBeenCalled();
      expect(warn).toHaveBeenCalled();
    } finally {
      warn.mockRestore();
      if (savedNodeEnv === undefined) delete process.env["NODE_ENV"];
      else process.env["NODE_ENV"] = savedNodeEnv;
    }
  });
});

describe("sendEmail — MAIL_TRANSPORT=resend", () => {
  it("sends via Resend when a key is present", async () => {
    process.env["MAIL_TRANSPORT"] = "resend";
    process.env["RESEND_API_KEY"] = "re_live_key";

    await sendEmail(params);

    expect(mockQuery).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("falls back to no-op without a key (same guard as legacy)", async () => {
    process.env["MAIL_TRANSPORT"] = "resend";

    await sendEmail(params);

    expect(fetchMock).not.toHaveBeenCalled();
    expect(mockQuery).not.toHaveBeenCalled();
  });
});
