/**
 * NOVA-3865 + J5 (spec D5): Partner booking-confirm webhook tests.
 * No live Postgres. @novel/db is fully mocked.
 *
 * Covers: HMAC verification, expiry rejection, replay rejection, happy-path
 * accept (contacting → confirmed + auto user confirmation email), and the
 * J5 decline paths: escalation to the next ranked candidate (booking stays
 * `contacting`, /tasks/escalate dispatched) and candidate exhaustion
 * (contacting → no_availability + user notification).
 */
import { createHmac } from "node:crypto";
import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";
import { createApp, type AppDeps } from "../app.js";
import { makePartnerToken } from "../lib/partnerToken.js";

// ─── Mock @novel/db ────────────────────────────────────────────────────────────
vi.mock("@novel/db", () => ({
  query: vi.fn(),
  withTransaction: vi.fn(),
  getPool: vi.fn(),
  closePool: vi.fn(),
  fixtures: {},
}));

// J5: the auto user-confirmation path is unit-tested in user-confirmation.test.ts;
// here we only assert the route wires into it exactly once on accept.
vi.mock("../lib/user-confirmation.js", () => ({
  deliverUserConfirmedEmail: vi.fn().mockResolvedValue(true),
  USER_CONFIRMED_TEMPLATE_ID: "user_booking_confirmed_email",
}));

// Task 6: booking_confirmed lifecycle trigger — spy so we assert the accept path
// fires it once on the final accept. enqueueDepsFromApp stays real.
vi.mock("../lib/marketing/enqueue.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../lib/marketing/enqueue.js")>();
  return {
    ...actual,
    enqueueTriggeredEmails: vi.fn().mockResolvedValue(undefined),
  };
});

// Task 6: exact-time dispatch — spy so we can assert enqueueUserNotification
// schedules a Cloud Task with the newly INSERTed whatsapp_messages row's id.
vi.mock("@novel/scheduling", () => ({ scheduleMessage: vi.fn() }));

import { withTransaction } from "@novel/db";
import { deliverUserConfirmedEmail } from "../lib/user-confirmation.js";
import { enqueueTriggeredEmails } from "../lib/marketing/enqueue.js";
import { scheduleMessage } from "@novel/scheduling";
const mockWithTransaction = withTransaction as ReturnType<typeof vi.fn>;
const mockDeliverConfirmation = deliverUserConfirmedEmail as ReturnType<typeof vi.fn>;
const mockEnqueueTriggered = enqueueTriggeredEmails as ReturnType<typeof vi.fn>;
const mockScheduleMessage = scheduleMessage as ReturnType<typeof vi.fn>;

// ─── Constants ────────────────────────────────────────────────────────────────

const PARTNER_SECRET = "test-partner-webhook-secret-32b";

// ─── App factory ──────────────────────────────────────────────────────────────

const stubVerify = vi.fn().mockResolvedValue({ uid: "u1" });
const stubDispatch = vi.fn();

function makeApp(overrides?: Partial<AppDeps>) {
  return createApp({
    verifyToken: stubVerify,
    dispatch: stubDispatch,
    adminUids: [],
    partnerWebhookSecret: PARTNER_SECRET,
    ...overrides,
  });
}

const app = makeApp();

// ─── Helpers ──────────────────────────────────────────────────────────────────

function makeTokenFor(bookingId: number, partnerId: number | null = 1) {
  return makePartnerToken(bookingId, partnerId, PARTNER_SECRET);
}

/**
 * Sets up mockWithTransaction with a client whose query mock routes on SQL
 * substrings (same idiom as the worker tests) so accept and both decline
 * branches share one fixture factory.
 *
 * Options:
 *   bookingStatus — the locked booking's status (default 'contacting')
 *   exhausted     — decline path: true → no eligible candidates remain
 */
function mockTransaction(opts: { bookingStatus?: string; exhausted?: boolean } = {}) {
  const txCalls: Array<[string, ReadonlyArray<unknown>]> = [];
  mockWithTransaction.mockImplementationOnce(async (fn: (client: unknown) => Promise<unknown>) => {
    const client = {
      query: vi.fn().mockImplementation(async (sql: string, params?: ReadonlyArray<unknown>) => {
        txCalls.push([sql, params ?? []]);
        if (sql.includes("FROM partner_confirm_tokens") && sql.includes("FOR UPDATE")) {
          return { rows: [{ used_at: null }] };
        }
        if (sql.includes("FROM bookings") && sql.includes("FOR UPDATE")) {
          return {
            rows: [{
              status: opts.bookingStatus ?? "contacting",
              user_id: 10,
              date: "2026-08-01",
              start_time_pref: "20:00",
            }],
          };
        }
        // Decline path: per-slot exhaustion check (NOT EXISTS eligible candidate).
        if (sql.includes("NOT EXISTS")) {
          return { rows: opts.exhausted ? [{ slot_type: "activity" }] : [] };
        }
        if (sql.includes("count(*)")) return { rows: [{ count: 0 }] };
        return { rows: [] };
      }),
    };
    return fn(client);
  });
  return txCalls;
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe("POST /partner/confirm — input validation", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns 422 when token is missing", async () => {
    const res = await request(app)
      .post("/partner/confirm")
      .send({ action: "partner_accept" });
    expect(res.status).toBe(422);
  });

  it("returns 422 when action is invalid", async () => {
    const { token } = makeTokenFor(1);
    const res = await request(app)
      .post("/partner/confirm")
      .send({ token, action: "bad_action" });
    expect(res.status).toBe(422);
  });

  it("returns 503 when partnerWebhookSecret is not configured", async () => {
    const unconfiguredApp = makeApp({ partnerWebhookSecret: undefined });
    const { token } = makeTokenFor(1);
    const res = await request(unconfiguredApp)
      .post("/partner/confirm")
      .send({ token, action: "partner_accept" });
    expect(res.status).toBe(503);
    expect(res.body).toMatchObject({ error: "partner_webhook_not_configured" });
  });
});

describe("POST /partner/confirm — HMAC verification", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns 401 for a tampered token", async () => {
    const { token } = makeTokenFor(42);
    const tampered = token.slice(0, -4) + "0000"; // corrupt the HMAC suffix
    const res = await request(app)
      .post("/partner/confirm")
      .send({ token: tampered, action: "partner_accept" });
    expect(res.status).toBe(401);
    expect(res.body).toMatchObject({ error: "invalid_token" });
  });

  it("returns 401 for a token signed with the wrong secret", async () => {
    const { token } = makePartnerToken(42, 1, "wrong-secret-xxxxxxxxxxxxxxxxx");
    const res = await request(app)
      .post("/partner/confirm")
      .send({ token, action: "partner_accept" });
    expect(res.status).toBe(401);
  });

  it("returns 410 for an expired token", async () => {
    // Build a token whose claims encode an expiry in the past.
    const pastClaims = Buffer.from(
      JSON.stringify({ b: 1, p: 1, e: Math.floor(Date.now() / 1000) - 1 })
    ).toString("base64url");
    const sig = createHmac("sha256", PARTNER_SECRET).update(pastClaims).digest("hex");
    const expiredToken = `${pastClaims}.${sig}`;

    const res = await request(app)
      .post("/partner/confirm")
      .send({ token: expiredToken, action: "partner_accept" });
    expect(res.status).toBe(410);
    expect(res.body).toMatchObject({ error: "token_expired" });
  });
});

describe("POST /partner/confirm — idempotency / replay rejection", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns 409 when token has already been used", async () => {
    const { token } = makeTokenFor(5);
    mockWithTransaction.mockImplementationOnce(async (fn: (client: unknown) => Promise<unknown>) => {
      const client = {
        query: vi.fn()
          // token row with used_at set (already consumed)
          .mockResolvedValueOnce({ rows: [{ used_at: "2026-07-01T10:00:00Z" }] }),
      };
      return fn(client);
    });

    const res = await request(app)
      .post("/partner/confirm")
      .send({ token, action: "partner_accept" });
    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({ error: "token_already_used" });
  });

  it("returns 401 when token_hash is not in DB (issued by another system)", async () => {
    const { token } = makeTokenFor(5);
    mockWithTransaction.mockImplementationOnce(async (fn: (client: unknown) => Promise<unknown>) => {
      const client = {
        query: vi.fn().mockResolvedValueOnce({ rows: [] }), // no token row
      };
      return fn(client);
    });

    const res = await request(app)
      .post("/partner/confirm")
      .send({ token, action: "partner_accept" });
    expect(res.status).toBe(401);
    expect(res.body).toMatchObject({ error: "invalid_token" });
  });
});

describe("POST /partner/confirm — state machine errors", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns 404 when booking does not exist", async () => {
    const { token } = makeTokenFor(999);
    mockWithTransaction.mockImplementationOnce(async (fn: (client: unknown) => Promise<unknown>) => {
      const client = {
        query: vi.fn()
          .mockResolvedValueOnce({ rows: [{ used_at: null }] }) // token row ok
          .mockResolvedValueOnce({ rows: [] }), // no booking
      };
      return fn(client);
    });

    const res = await request(app)
      .post("/partner/confirm")
      .send({ token, action: "partner_accept" });
    expect(res.status).toBe(404);
    expect(res.body).toMatchObject({ error: "booking_not_found" });
  });

  it("returns 409 when booking is not in contacting state", async () => {
    const { token } = makeTokenFor(7);
    mockTransaction({ bookingStatus: "confirmed" });

    const res = await request(app)
      .post("/partner/confirm")
      .send({ token, action: "partner_accept" });
    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({ error: "wrong_state", currentStatus: "confirmed" });
  });
});

describe("POST /partner/confirm — accept path", () => {
  beforeEach(() => vi.clearAllMocks());

  it("accept: transitions contacting → confirmed and returns ok", async () => {
    const { token } = makeTokenFor(10);
    const txCalls = mockTransaction();

    const res = await request(app)
      .post("/partner/confirm")
      .send({ token, action: "partner_accept" });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      ok: true,
      action: "partner_accept",
      status: "confirmed",
    });
    expect(mockWithTransaction).toHaveBeenCalledTimes(1);
    expect(txCalls.some(([sql]) => sql.includes("UPDATE bookings SET status = 'confirmed'"))).toBe(true);
  });

  it("accept: queues a user notification whatsapp_message (append-only)", async () => {
    const { token } = makeTokenFor(12);
    const txCalls = mockTransaction();

    await request(app)
      .post("/partner/confirm")
      .send({ token, action: "partner_accept" });

    const insert = txCalls.find(([sql]) => sql.includes("INSERT INTO whatsapp_messages"));
    expect(insert).toBeDefined();
    expect(insert![1]).toContain(10); // user_id
    expect(insert![1]).toContain("booking_confirmed_partner"); // step_key
    expect(insert![1]).toContain("user_booking_confirmed"); // governed template
  });

  it("accept: auto-delivers the user confirmation email exactly once (J5)", async () => {
    const { token } = makeTokenFor(13);
    mockTransaction();

    const res = await request(app)
      .post("/partner/confirm")
      .send({ token, action: "partner_accept" });

    expect(res.status).toBe(200);
    await vi.waitFor(() => expect(mockDeliverConfirmation).toHaveBeenCalledTimes(1));
    expect(mockDeliverConfirmation).toHaveBeenCalledWith(13);
    // No escalation on accept.
    expect(stubDispatch).not.toHaveBeenCalled();
  });

  it("accept: fires the booking_confirmed marketing trigger with the humanizable date (Task 6)", async () => {
    const { token } = makeTokenFor(13);
    mockTransaction();

    const res = await request(app)
      .post("/partner/confirm")
      .send({ token, action: "partner_accept" });

    expect(res.status).toBe(200);
    await vi.waitFor(() => expect(mockEnqueueTriggered).toHaveBeenCalledTimes(1));
    expect(mockEnqueueTriggered).toHaveBeenCalledWith(
      expect.anything(),
      "booking_confirmed",
      { userId: 10, bookingId: 13, bookingDateIso: "2026-08-01" },
    );
  });
});

describe("POST /partner/confirm — decline escalates (J5)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("decline with a next candidate: booking stays contacting and /tasks/escalate is dispatched", async () => {
    const { token } = makeTokenFor(11, 1);
    const txCalls = mockTransaction({ exhausted: false });

    const res = await request(app)
      .post("/partner/confirm")
      .send({ token, action: "partner_decline" });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      ok: true,
      action: "partner_decline",
      status: "contacting",
    });

    // Declined candidate exhausted (excluded_reason='partner_declined', partner 1).
    const candidateUpdate = txCalls.find(([sql]) => sql.includes("UPDATE match_candidates"));
    expect(candidateUpdate).toBeDefined();
    expect(candidateUpdate![0]).toContain("'partner_declined'");
    expect(candidateUpdate![1]).toEqual([11, 1]);

    // No hard-cancel, no status change — escalation handles the next contact.
    expect(txCalls.some(([sql]) => sql.includes("UPDATE bookings SET status"))).toBe(false);
    expect(txCalls.some(([sql]) => sql.includes("INSERT INTO whatsapp_messages"))).toBe(false);

    // Worker escalate task dispatched fire-and-forget.
    expect(stubDispatch).toHaveBeenCalledWith("escalate", 11);
    expect(mockDeliverConfirmation).not.toHaveBeenCalled();
  });

  it("decline with candidates exhausted: contacting → no_availability + user notification", async () => {
    const { token } = makeTokenFor(14, 1);
    const txCalls = mockTransaction({ exhausted: true });

    const res = await request(app)
      .post("/partner/confirm")
      .send({ token, action: "partner_decline" });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      ok: true,
      action: "partner_decline",
      status: "no_availability",
    });

    expect(txCalls.some(([sql]) => sql.includes("UPDATE bookings SET status = 'no_availability'"))).toBe(true);

    // User notification enqueued (append-only, governed template).
    const insert = txCalls.find(([sql]) => sql.includes("INSERT INTO whatsapp_messages"));
    expect(insert).toBeDefined();
    expect(insert![1]).toContain("booking_declined_partner"); // step_key
    expect(insert![1]).toContain("user_booking_declined"); // governed template

    // Nothing left to escalate to.
    expect(stubDispatch).not.toHaveBeenCalled();
  });

  it("decline consumes the token (single-use) before escalating", async () => {
    const { token } = makeTokenFor(15, 1);
    const txCalls = mockTransaction({ exhausted: false });

    await request(app)
      .post("/partner/confirm")
      .send({ token, action: "partner_decline" });

    const consume = txCalls.find(([sql]) => sql.includes("UPDATE partner_confirm_tokens SET used_at"));
    expect(consume).toBeDefined();
    expect(consume![1]).toContain("partner_decline");
  });
});

describe("POST /partner/confirm — scheduleMessage wiring (Task 6)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("schedules a whatsapp task when enqueueUserNotification inserts a new row", async () => {
    const { token } = makeTokenFor(14, 1);
    // Same transaction fixture as "decline with candidates exhausted" above
    // (mockTransaction({ exhausted: true })) except the whatsapp_messages
    // INSERT is given its own branch — RETURNING id now matters — so it
    // returns a row instead of falling through to mockTransaction's generic
    // `{ rows: [] }` default.
    mockWithTransaction.mockImplementationOnce(async (fn: (client: unknown) => Promise<unknown>) => {
      const client = {
        query: vi.fn().mockImplementation(async (sql: string, params?: ReadonlyArray<unknown>) => {
          if (sql.includes("FROM partner_confirm_tokens") && sql.includes("FOR UPDATE")) {
            return { rows: [{ used_at: null }] };
          }
          if (sql.includes("FROM bookings") && sql.includes("FOR UPDATE")) {
            return {
              rows: [{ status: "contacting", user_id: 10, date: "2026-08-01", start_time_pref: "20:00" }],
            };
          }
          if (sql.includes("NOT EXISTS")) return { rows: [{ slot_type: "activity" }] }; // candidates exhausted
          if (sql.includes("count(*)")) return { rows: [{ count: 0 }] }; // no existing step yet
          if (sql.includes("INSERT INTO whatsapp_messages")) return { rows: [{ id: 321 }] };
          void params;
          return { rows: [] };
        }),
      };
      return fn(client);
    });

    const res = await request(app)
      .post("/partner/confirm")
      .send({ token, action: "partner_decline" });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, action: "partner_decline", status: "no_availability" });
    expect(mockScheduleMessage).toHaveBeenCalledTimes(1);
    expect(mockScheduleMessage).toHaveBeenCalledWith({
      channel: "whatsapp",
      messageId: 321,
      scheduledFor: expect.any(Date),
    });
  });

  it("does not call scheduleMessage when enqueueUserNotification is a no-op (step already recorded)", async () => {
    const { token } = makeTokenFor(14, 1);
    mockWithTransaction.mockImplementationOnce(async (fn: (client: unknown) => Promise<unknown>) => {
      const client = {
        query: vi.fn().mockImplementation(async (sql: string) => {
          if (sql.includes("FROM partner_confirm_tokens") && sql.includes("FOR UPDATE")) {
            return { rows: [{ used_at: null }] };
          }
          if (sql.includes("FROM bookings") && sql.includes("FOR UPDATE")) {
            return {
              rows: [{ status: "contacting", user_id: 10, date: "2026-08-01", start_time_pref: "20:00" }],
            };
          }
          if (sql.includes("NOT EXISTS")) return { rows: [{ slot_type: "activity" }] }; // candidates exhausted
          if (sql.includes("count(*)")) return { rows: [{ count: 1 }] }; // step already recorded — no INSERT
          return { rows: [] };
        }),
      };
      return fn(client);
    });

    const res = await request(app)
      .post("/partner/confirm")
      .send({ token, action: "partner_decline" });

    expect(res.status).toBe(200);
    expect(mockScheduleMessage).not.toHaveBeenCalled();
  });
});
