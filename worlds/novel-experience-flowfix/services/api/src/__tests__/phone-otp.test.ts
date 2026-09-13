/**
 * WhatsApp phone verification (OTP) tests — 2026-07-20.
 *
 * POST /me/phone/verify-start: sends a 6-digit code over WhatsApp to the
 * saved number (one phone_otp_codes row per user, SHA-256 hash only), with
 * row-count rate limiting. POST /me/phone/verify-check: compares the code,
 * flips users.phone_verified on match, caps attempts.
 *
 * Same DB-mock strategy as me-routes.test.ts.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";
import { createApp } from "../app.js";
import { hashOtpCode, OTP_MAX_ATTEMPTS } from "../lib/phone-otp.js";

vi.mock("@novel/db", () => {
  const mockQuery = vi.fn();
  const mockWithTransaction = vi.fn();
  return {
    query: mockQuery,
    withTransaction: mockWithTransaction,
    getPool: vi.fn(),
    closePool: vi.fn(),
    fixtures: {},
  };
});
vi.mock("../lib/marketing/enqueue.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../lib/marketing/enqueue.js")>();
  return { ...actual, enqueueTriggeredEmails: vi.fn().mockResolvedValue(undefined) };
});
vi.mock("../lib/email-verification.js", () => ({
  enqueueVerificationEmail: vi.fn().mockResolvedValue(undefined),
  syncVerificationStatus: vi.fn().mockResolvedValue(true),
}));
vi.mock("../auth/firebase.js", () => ({ getAdminAuth: () => ({}) }));

import { query, withTransaction } from "@novel/db";
const mockQuery = query as ReturnType<typeof vi.fn>;
const mockWithTransaction = withTransaction as ReturnType<typeof vi.fn>;

const stubVerify = vi.fn();
const stubSendWhatsApp = vi.fn();
const stubSendWhatsAppTemplate = vi.fn();

function makeApp(overrides: Record<string, unknown> = {}) {
  return createApp({
    verifyToken: stubVerify,
    dispatch: vi.fn(),
    adminUids: ["admin-uid"],
    sendWhatsApp: stubSendWhatsApp,
    ...overrides,
  });
}
const app = makeApp();

/** ensureUserRow upsert RETURNING row. */
function upsertRow(phoneVerified = false) {
  return {
    user_id: 88,
    language: "nl",
    terms_accepted_at: "2026-07-01T00:00:00Z",
    email_verified_at: null,
    phone_verified: phoneVerified,
    is_new: false,
  };
}

/** Wire mockWithTransaction to a fake client with the given query fn. */
function txClient(clientQuery: ReturnType<typeof vi.fn>) {
  mockWithTransaction.mockImplementation(async (fn: (c: unknown) => Promise<unknown>) =>
    fn({ query: clientQuery })
  );
  return clientQuery;
}

beforeEach(() => {
  vi.clearAllMocks();
  stubVerify.mockResolvedValue({ uid: "user-1", email: "a@b.com", name: "Ada" });
  stubSendWhatsApp.mockResolvedValue("wamid.test.1");
  stubSendWhatsAppTemplate.mockResolvedValue("wamid.template.1");
});

describe("POST /me/phone/verify-start", () => {
  it("stores a hashed code and sends it over WhatsApp (202)", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [upsertRow()], rowCount: 1 }) // ensureUserRow
      .mockResolvedValueOnce({ rows: [{ phone: "+32470123456", language: "nl" }], rowCount: 1 });
    const clientQuery = txClient(
      vi
        .fn()
        .mockResolvedValueOnce({ rows: [], rowCount: 0 }) // no prior OTP row
        .mockResolvedValueOnce({ rows: [], rowCount: 1 }) // upsert
    );

    const res = await request(app)
      .post("/me/phone/verify-start")
      .set("Authorization", "Bearer tok")
      .send({});

    expect(res.status).toBe(202);
    expect(res.body).toEqual({ ok: true, sent: true });

    const insertSql = String(clientQuery.mock.calls[1]?.[0]);
    expect(insertSql).toMatch(/INSERT INTO phone_otp_codes/);
    expect(insertSql).toMatch(/ON CONFLICT \(user_id\)/);

    // The WhatsApp body carries the same code whose hash was stored.
    expect(stubSendWhatsApp).toHaveBeenCalledTimes(1);
    const [toPhone, body] = stubSendWhatsApp.mock.calls[0] as [string, string];
    expect(toPhone).toBe("+32470123456");
    const code = /([0-9]{6})/.exec(body)?.[1];
    expect(code).toBeDefined();
    expect(clientQuery.mock.calls[1]?.[1]?.[1]).toBe(hashOtpCode(code!));
  });

  it("422s when no phone has been saved yet", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [upsertRow()], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [{ phone: null, language: "nl" }], rowCount: 1 });

    const res = await request(app)
      .post("/me/phone/verify-start")
      .set("Authorization", "Bearer tok")
      .send({});

    expect(res.status).toBe(422);
    expect(res.body.error).toBe("no_phone");
    expect(stubSendWhatsApp).not.toHaveBeenCalled();
  });

  it("429s inside the 60s resend cooldown", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [upsertRow()], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [{ phone: "+32470123456", language: "nl" }], rowCount: 1 });
    txClient(
      vi.fn().mockResolvedValueOnce({
        rows: [{ last_sent_at: new Date().toISOString(), sends_today: 1, sends_day: "2026-07-20" }],
        rowCount: 1,
      })
    );

    const res = await request(app)
      .post("/me/phone/verify-start")
      .set("Authorization", "Bearer tok")
      .send({});

    expect(res.status).toBe(429);
    expect(res.body.error).toBe("rate_limited");
    expect(res.body.retryAfterSec).toBeGreaterThan(0);
    expect(stubSendWhatsApp).not.toHaveBeenCalled();
  });

  it("502s honestly when WhatsApp refuses the send", async () => {
    stubSendWhatsApp.mockResolvedValue(null);
    mockQuery
      .mockResolvedValueOnce({ rows: [upsertRow()], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [{ phone: "+32470123456", language: "nl" }], rowCount: 1 });
    txClient(
      vi
        .fn()
        .mockResolvedValueOnce({ rows: [], rowCount: 0 })
        .mockResolvedValueOnce({ rows: [], rowCount: 1 })
    );

    const res = await request(app)
      .post("/me/phone/verify-start")
      .set("Authorization", "Bearer tok")
      .send({});

    expect(res.status).toBe(502);
    expect(res.body.error).toBe("send_failed");
  });

  it("202s with sent:false when no WhatsApp sender is configured (dev/capture)", async () => {
    const appNoWa = makeApp({ sendWhatsApp: undefined });
    mockQuery
      .mockResolvedValueOnce({ rows: [upsertRow()], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [{ phone: "+32470123456", language: "nl" }], rowCount: 1 });
    txClient(
      vi
        .fn()
        .mockResolvedValueOnce({ rows: [], rowCount: 0 })
        .mockResolvedValueOnce({ rows: [], rowCount: 1 })
    );

    const res = await request(appNoWa)
      .post("/me/phone/verify-start")
      .set("Authorization", "Bearer tok")
      .send({});

    expect(res.status).toBe(202);
    expect(res.body).toEqual({ ok: true, sent: false });
  });

  it("prefers the Authentication template over plain text when configured (first-contact delivery)", async () => {
    const appWithTemplate = makeApp({
      sendWhatsAppTemplate: stubSendWhatsAppTemplate,
      whatsappOtpTemplate: { name: "verify_code_1", langNl: "nl", langEn: "en_US" },
    });
    mockQuery
      .mockResolvedValueOnce({ rows: [upsertRow()], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [{ phone: "+32470123456", language: "nl" }], rowCount: 1 });
    txClient(
      vi
        .fn()
        .mockResolvedValueOnce({ rows: [], rowCount: 0 })
        .mockResolvedValueOnce({ rows: [], rowCount: 1 })
    );

    const res = await request(appWithTemplate)
      .post("/me/phone/verify-start")
      .set("Authorization", "Bearer tok")
      .send({});

    expect(res.status).toBe(202);
    expect(stubSendWhatsAppTemplate).toHaveBeenCalledTimes(1);
    const [toPhone, name, languageCode, code] = stubSendWhatsAppTemplate.mock.calls[0] as [
      string, string, string, string,
    ];
    expect(toPhone).toBe("+32470123456");
    expect(name).toBe("verify_code_1");
    expect(languageCode).toBe("nl"); // user's language is nl (upsertRow default)
    expect(code).toMatch(/^[0-9]{6}$/);
    expect(stubSendWhatsApp).not.toHaveBeenCalled();
  });

  it("no-ops with ok when the phone is already verified", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [upsertRow(true)], rowCount: 1 });

    const res = await request(app)
      .post("/me/phone/verify-start")
      .set("Authorization", "Bearer tok")
      .send({});

    expect(res.status).toBe(200);
    expect(res.body.alreadyVerified).toBe(true);
    expect(stubSendWhatsApp).not.toHaveBeenCalled();
  });
});

describe("POST /me/phone/verify-check", () => {
  function otpRow(overrides: Record<string, unknown> = {}) {
    return {
      code_hash: hashOtpCode("123456"),
      expires_at: new Date(Date.now() + 5 * 60_000).toISOString(),
      attempts: 0,
      ...overrides,
    };
  }

  it("flips users.phone_verified on the right code", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [upsertRow()], rowCount: 1 });
    const clientQuery = txClient(
      vi
        .fn()
        .mockResolvedValueOnce({ rows: [otpRow()], rowCount: 1 }) // FOR UPDATE read
        .mockResolvedValueOnce({ rows: [], rowCount: 1 }) // attempts + 1
        .mockResolvedValueOnce({ rows: [], rowCount: 1 }) // users.phone_verified
    );

    const res = await request(app)
      .post("/me/phone/verify-check")
      .set("Authorization", "Bearer tok")
      .send({ code: "123456" });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true, phoneVerified: true });
    const updateSql = String(clientQuery.mock.calls[2]?.[0]);
    expect(updateSql).toMatch(/UPDATE users SET phone_verified = TRUE/);
  });

  it("422s wrong_code with attemptsLeft and burns an attempt", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [upsertRow()], rowCount: 1 });
    const clientQuery = txClient(
      vi
        .fn()
        .mockResolvedValueOnce({ rows: [otpRow()], rowCount: 1 })
        .mockResolvedValueOnce({ rows: [], rowCount: 1 })
    );

    const res = await request(app)
      .post("/me/phone/verify-check")
      .set("Authorization", "Bearer tok")
      .send({ code: "654321" });

    expect(res.status).toBe(422);
    expect(res.body.error).toBe("wrong_code");
    expect(res.body.attemptsLeft).toBe(OTP_MAX_ATTEMPTS - 1);
    expect(String(clientQuery.mock.calls[1]?.[0])).toMatch(/attempts = attempts \+ 1/);
  });

  it("422s expired for a stale code", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [upsertRow()], rowCount: 1 });
    txClient(
      vi.fn().mockResolvedValueOnce({
        rows: [otpRow({ expires_at: new Date(Date.now() - 60_000).toISOString() })],
        rowCount: 1,
      })
    );

    const res = await request(app)
      .post("/me/phone/verify-check")
      .set("Authorization", "Bearer tok")
      .send({ code: "123456" });

    expect(res.status).toBe(422);
    expect(res.body.error).toBe("expired");
  });

  it("429s once the attempt cap is reached", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [upsertRow()], rowCount: 1 });
    txClient(
      vi.fn().mockResolvedValueOnce({
        rows: [otpRow({ attempts: OTP_MAX_ATTEMPTS })],
        rowCount: 1,
      })
    );

    const res = await request(app)
      .post("/me/phone/verify-check")
      .set("Authorization", "Bearer tok")
      .send({ code: "123456" });

    expect(res.status).toBe(429);
    expect(res.body.error).toBe("too_many_attempts");
  });

  it("422s on a malformed code without touching the DB", async () => {
    const res = await request(app)
      .post("/me/phone/verify-check")
      .set("Authorization", "Bearer tok")
      .send({ code: "12ab" });

    expect(res.status).toBe(422);
    expect(res.body.error).toBe("invalid_code_format");
    expect(mockQuery).not.toHaveBeenCalled();
  });
});

describe("GET /me — phoneVerified in the response", () => {
  it("mirrors users.phone_verified", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [upsertRow(true)], rowCount: 1 }) // ensureUserRow
      .mockResolvedValueOnce({ rows: [{ user_id: 88 }], rowCount: 1 }); // taste profile

    const res = await request(app).get("/me").set("Authorization", "Bearer tok");

    expect(res.status).toBe(200);
    expect(res.body.phoneVerified).toBe(true);
  });
});
