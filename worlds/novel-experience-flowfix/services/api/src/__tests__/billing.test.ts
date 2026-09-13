/**
 * NOVA-282 billing route tests — no live Postgres, no Stripe network calls.
 * @novel/db is fully mocked; Stripe deps are injected stubs.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";
import { createApp, type AppDeps } from "../app.js";

// ─── Mock @novel/db ────────────────────────────────────────────────────────
vi.mock("@novel/db", () => {
  const mockQuery = vi.fn();
  return {
    query: mockQuery,
    withTransaction: vi.fn(),
    getPool: vi.fn(),
    closePool: vi.fn(),
    fixtures: {}
  };
});

// ─── Mock notifySlack (prevent actual Slack calls) ─────────────────────────
vi.mock("../lib/notifySlack.js", () => ({
  notifySlack: vi.fn().mockResolvedValue(undefined)
}));

// Task 6: the payment_succeeded lifecycle trigger. Spy on it so we can assert
// the webhook fires it (booking + voucher) exactly once on a NEW payment, and
// that a throwing trigger never breaks the webhook. enqueueDepsFromApp stays real.
vi.mock("../lib/marketing/enqueue.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../lib/marketing/enqueue.js")>();
  return {
    ...actual,
    enqueueTriggeredEmails: vi.fn().mockResolvedValue(undefined),
  };
});

import { query } from "@novel/db";
import { enqueueTriggeredEmails } from "../lib/marketing/enqueue.js";
const mockQuery = query as ReturnType<typeof vi.fn>;
const mockEnqueueTriggered = enqueueTriggeredEmails as ReturnType<typeof vi.fn>;

// ─── Stub deps ────────────────────────────────────────────────────────────

const stubVerify = vi.fn().mockResolvedValue({ uid: "user-1", email: "test@example.com" });
const stubDispatch = vi.fn();
const stubCreateCheckoutSession = vi.fn().mockResolvedValue("https://checkout.stripe.com/test");
const stubConstructWebhookEvent = vi.fn();

function makeApp(overrides?: Partial<AppDeps>) {
  return createApp({
    verifyToken: stubVerify,
    dispatch: stubDispatch,
    adminUids: ["admin-uid"],
    createCheckoutSession: stubCreateCheckoutSession,
    constructWebhookEvent: stubConstructWebhookEvent,
    stripeWebhookSecret: "whsec_test",
    frontendUrl: "http://localhost:5173",
    ...overrides
  });
}

const app = makeApp();

// ─── POST /billing/checkout ────────────────────────────────────────────────

describe("POST /billing/checkout", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    stubVerify.mockResolvedValue({ uid: "user-1" });
    stubCreateCheckoutSession.mockResolvedValue("https://checkout.stripe.com/test");
  });

  it("returns the Stripe checkout URL for a valid booking", async () => {
    // getUserId
    mockQuery.mockResolvedValueOnce({ rows: [{ user_id: 42 }], rowCount: 1 });
    // booking lookup (user-scoped)
    mockQuery.mockResolvedValueOnce({ rows: [{ type: "single" }], rowCount: 1 });

    const res = await request(app)
      .post("/billing/checkout")
      .set("Authorization", "Bearer tok")
      .send({ bookingId: 10 });

    expect(res.status).toBe(200);
    expect(res.body.url).toBe("https://checkout.stripe.com/test");
    expect(stubCreateCheckoutSession).toHaveBeenCalledWith(
      expect.objectContaining({
        bookingId: 10,
        bookingType: "single",
        userId: 42,
        amountEurCents: 399, // €3.99 for single
        successUrl: "http://localhost:5173/bookings/10?payment=success",
        cancelUrl: "http://localhost:5173/bookings/10?payment=cancelled",
      })
    );
  });

  it("charges the correct fee for multi bookings (€4.99 → 499 cents)", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ user_id: 42 }], rowCount: 1 });
    mockQuery.mockResolvedValueOnce({ rows: [{ type: "multi" }], rowCount: 1 });

    await request(app)
      .post("/billing/checkout")
      .set("Authorization", "Bearer tok")
      .send({ bookingId: 11 });

    expect(stubCreateCheckoutSession).toHaveBeenCalledWith(
      expect.objectContaining({ amountEurCents: 499 })
    );
  });

  it("charges the correct fee for themed bookings (€5.99 → 599 cents, spec H5)", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ user_id: 42 }], rowCount: 1 });
    mockQuery.mockResolvedValueOnce({ rows: [{ type: "themed" }], rowCount: 1 });

    await request(app)
      .post("/billing/checkout")
      .set("Authorization", "Bearer tok")
      .send({ bookingId: 12 });

    expect(stubCreateCheckoutSession).toHaveBeenCalledWith(
      expect.objectContaining({ amountEurCents: 599 })
    );
  });

  it("threads attribution into the Stripe checkout session params (→ session metadata)", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ user_id: 42 }], rowCount: 1 });
    mockQuery.mockResolvedValueOnce({ rows: [{ type: "single" }], rowCount: 1 });

    await request(app)
      .post("/billing/checkout")
      .set("Authorization", "Bearer tok")
      .send({
        bookingId: 10,
        attribution: { utm_source: "news", utm_medium: "email", utm_campaign: "welcome" },
      });

    expect(stubCreateCheckoutSession).toHaveBeenCalledWith(
      expect.objectContaining({
        attribution: { utm_source: "news", utm_medium: "email", utm_campaign: "welcome" },
      })
    );
  });

  it("accepts a checkout with no attribution (attribution undefined)", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ user_id: 42 }], rowCount: 1 });
    mockQuery.mockResolvedValueOnce({ rows: [{ type: "single" }], rowCount: 1 });

    const res = await request(app)
      .post("/billing/checkout")
      .set("Authorization", "Bearer tok")
      .send({ bookingId: 10 });

    expect(res.status).toBe(200);
    expect(stubCreateCheckoutSession).toHaveBeenCalledWith(
      expect.objectContaining({ attribution: undefined })
    );
  });

  it("returns 404 when the booking belongs to a different user", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ user_id: 42 }], rowCount: 1 });
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 }); // not found for user 42

    const res = await request(app)
      .post("/billing/checkout")
      .set("Authorization", "Bearer tok")
      .send({ bookingId: 999 });

    expect(res.status).toBe(404);
    expect(res.body.error).toBe("not_found");
  });

  it("returns 422 when bookingId is missing", async () => {
    const res = await request(app)
      .post("/billing/checkout")
      .set("Authorization", "Bearer tok")
      .send({});

    expect(res.status).toBe(422);
    expect(res.body.error).toBe("validation");
  });

  it("returns a passthrough URL when Stripe is not configured", async () => {
    const unconfiguredApp = makeApp({ createCheckoutSession: undefined });
    // Still need getUserId to work… but actually it returns before that check.
    const res = await request(unconfiguredApp)
      .post("/billing/checkout")
      .set("Authorization", "Bearer tok")
      .send({ bookingId: 10 });

    expect(res.status).toBe(200);
    expect(res.body.url).toContain("/bookings/10?payment=skipped");
    expect(mockQuery).not.toHaveBeenCalled();
  });

  it("returns 401 without auth token", async () => {
    const res = await request(app).post("/billing/checkout").send({ bookingId: 10 });
    expect(res.status).toBe(401);
  });

  it("returns 502 when Stripe returns null URL", async () => {
    stubCreateCheckoutSession.mockResolvedValueOnce(null);
    mockQuery.mockResolvedValueOnce({ rows: [{ user_id: 42 }], rowCount: 1 });
    mockQuery.mockResolvedValueOnce({ rows: [{ type: "single" }], rowCount: 1 });

    const res = await request(app)
      .post("/billing/checkout")
      .set("Authorization", "Bearer tok")
      .send({ bookingId: 10 });

    expect(res.status).toBe(502);
    expect(res.body.error).toBe("checkout_unavailable");
  });
});

// ─── POST /billing/webhook ─────────────────────────────────────────────────

describe("POST /billing/webhook", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  function makeWebhookEvent(type: string, obj: Record<string, unknown>) {
    return { type, data: { object: obj } };
  }

  it("writes a charge row on checkout.session.completed", async () => {
    stubConstructWebhookEvent.mockReturnValueOnce(
      makeWebhookEvent("checkout.session.completed", {
        id: "cs_test_abc123",
        amount_total: 399,
        metadata: { bookingId: "10", userId: "42" }
      })
    );
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 1 }); // INSERT billing_ledger

    const res = await request(app)
      .post("/billing/webhook")
      .set("stripe-signature", "valid-sig")
      .set("Content-Type", "application/json")
      .send(Buffer.from('{"type":"checkout.session.completed"}'));

    expect(res.status).toBe(200);
    expect(res.body.received).toBe(true);

    // Verify parameterized insert with correct values
    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining("INSERT INTO billing_ledger"),
      [42, 10, "3.99", "cs_test_abc123"]
    );
  });

  it("ignores payment_intent.succeeded — no double-charge (ledger writes on the session event only)", async () => {
    // A single hosted-Checkout payment emits BOTH checkout.session.completed AND
    // payment_intent.succeeded, each with a different object id. Writing on both
    // double-charges the ledger, so the PI event must be a no-op.
    stubConstructWebhookEvent.mockReturnValueOnce(
      makeWebhookEvent("payment_intent.succeeded", {
        id: "pi_test_xyz",
        amount: 499,
        metadata: { bookingId: "11", userId: "42" }
      })
    );

    const res = await request(app)
      .post("/billing/webhook")
      .set("stripe-signature", "valid-sig")
      .set("Content-Type", "application/json")
      .send(Buffer.from("{}"));

    expect(res.status).toBe(200);
    expect(mockQuery).not.toHaveBeenCalled();
  });

  it("is idempotent — duplicate provider_ref silently no-ops (ON CONFLICT DO NOTHING)", async () => {
    stubConstructWebhookEvent.mockReturnValue(
      makeWebhookEvent("checkout.session.completed", {
        id: "cs_test_dup",
        amount_total: 399,
        metadata: { bookingId: "10", userId: "42" }
      })
    );
    // NOVA-311: each delivery runs billing_ledger INSERT + conversions INSERT
    // (both ON CONFLICT DO NOTHING). The DB dedupes on provider_ref.
    mockQuery.mockResolvedValue({ rows: [], rowCount: 0 });

    const body = Buffer.from("{}");
    const first = await request(app)
      .post("/billing/webhook")
      .set("stripe-signature", "sig")
      .set("Content-Type", "application/json")
      .send(body);
    const second = await request(app)
      .post("/billing/webhook")
      .set("stripe-signature", "sig")
      .set("Content-Type", "application/json")
      .send(body);

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    // 2 deliveries × (ledger + conversions) = 4 DB writes; idempotency is at the DB.
    expect(mockQuery).toHaveBeenCalledTimes(4);
  });

  it("returns 400 on invalid Stripe signature", async () => {
    stubConstructWebhookEvent.mockImplementationOnce(() => {
      throw new Error("No signatures found matching the expected signature for payload");
    });

    const res = await request(app)
      .post("/billing/webhook")
      .set("stripe-signature", "bad-sig")
      .set("Content-Type", "application/json")
      .send(Buffer.from("{}"));

    expect(res.status).toBe(400);
    expect(res.body.error).toBe("invalid_signature");
  });

  it("returns 200 (no-op) when Stripe is not configured", async () => {
    const unconfiguredApp = makeApp({
      constructWebhookEvent: undefined,
      stripeWebhookSecret: undefined
    });

    const res = await request(unconfiguredApp)
      .post("/billing/webhook")
      .set("stripe-signature", "sig")
      .set("Content-Type", "application/json")
      .send(Buffer.from("{}"));

    expect(res.status).toBe(200);
    expect(res.body.received).toBe(true);
    expect(mockQuery).not.toHaveBeenCalled();
  });

  it("ignores unhandled event types without touching the ledger", async () => {
    stubConstructWebhookEvent.mockReturnValueOnce(
      makeWebhookEvent("charge.updated", { id: "ch_xxx" })
    );

    const res = await request(app)
      .post("/billing/webhook")
      .set("stripe-signature", "sig")
      .set("Content-Type", "application/json")
      .send(Buffer.from("{}"));

    expect(res.status).toBe(200);
    expect(mockQuery).not.toHaveBeenCalled();
  });
});

// ─── NOVA-311 conversions row (attribution → conversions on payment) ───────

describe("POST /billing/webhook — conversions row", () => {
  function makeWebhookEvent(type: string, obj: Record<string, unknown>) {
    return { type, data: { object: obj } };
  }

  function fireWebhook() {
    return request(app)
      .post("/billing/webhook")
      .set("stripe-signature", "sig")
      .set("Content-Type", "application/json")
      .send(Buffer.from("{}"));
  }

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("inserts a conversions row (utm from metadata) after the ledger insert", async () => {
    stubConstructWebhookEvent.mockReturnValueOnce(
      makeWebhookEvent("checkout.session.completed", {
        id: "cs_conv_1",
        amount_total: 399,
        metadata: {
          bookingId: "10",
          userId: "42",
          utm_source: "news",
          utm_medium: "email",
          utm_campaign: "welcome",
        },
      }),
    );
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 1 }); // billing_ledger INSERT
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 1 }); // conversions INSERT

    const res = await fireWebhook();
    expect(res.status).toBe(200);
    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining("INSERT INTO conversions"),
      [10, 42, "3.99", "news", "email", "welcome", "cs_conv_1"],
    );
  });

  it("inserts a conversions row with null utm when no attribution was captured", async () => {
    stubConstructWebhookEvent.mockReturnValueOnce(
      makeWebhookEvent("checkout.session.completed", {
        id: "cs_conv_noattr",
        amount_total: 590,
        metadata: { bookingId: "12", userId: "42" },
      }),
    );
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 1 });
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 1 });

    const res = await fireWebhook();
    expect(res.status).toBe(200);
    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining("INSERT INTO conversions"),
      [12, 42, "5.90", null, null, null, "cs_conv_noattr"],
    );
  });

  it("inserts a conversions row for a voucher payment (no booking_id)", async () => {
    stubConstructWebhookEvent.mockReturnValueOnce(
      makeWebhookEvent("checkout.session.completed", {
        id: "cs_conv_voucher",
        amount_total: 2999,
        metadata: {
          type: "voucher",
          voucherCode: "GIFT10",
          userId: "42",
          utm_source: "insta",
          utm_campaign: "gift",
        },
      }),
    );
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 }); // UPDATE vouchers (no flip)
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 1 }); // conversions INSERT

    const res = await fireWebhook();
    expect(res.status).toBe(200);
    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining("INSERT INTO conversions"),
      [null, 42, "29.99", "insta", null, "gift", "cs_conv_voucher"],
    );
  });

  it("a failing conversions write never breaks the webhook (still 200, ledger stands)", async () => {
    stubConstructWebhookEvent.mockReturnValueOnce(
      makeWebhookEvent("checkout.session.completed", {
        id: "cs_conv_boom",
        amount_total: 399,
        metadata: { bookingId: "10", userId: "42" },
      }),
    );
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 1 }); // ledger ok
    mockQuery.mockRejectedValueOnce(new Error("conversions exploded")); // conversions fails

    const res = await fireWebhook();
    expect(res.status).toBe(200);
    expect(res.body.received).toBe(true);
  });
});

// ─── payment_succeeded lifecycle trigger (Task 6) ──────────────────────────

describe("POST /billing/webhook — payment_succeeded enqueue trigger", () => {
  function makeWebhookEvent(type: string, obj: Record<string, unknown>) {
    return { type, data: { object: obj } };
  }

  function fireWebhook() {
    return request(app)
      .post("/billing/webhook")
      .set("stripe-signature", "sig")
      .set("Content-Type", "application/json")
      .send(Buffer.from("{}"));
  }

  beforeEach(() => {
    vi.clearAllMocks();
    mockEnqueueTriggered.mockResolvedValue(undefined);
  });

  it("fires payment_succeeded (booking ctx) once on a NEW ledger row", async () => {
    stubConstructWebhookEvent.mockReturnValueOnce(
      makeWebhookEvent("checkout.session.completed", {
        id: "cs_pay_1",
        amount_total: 399,
        metadata: { bookingId: "10", userId: "42" },
      }),
    );
    mockQuery.mockResolvedValueOnce({ rows: [{ id: 1 }], rowCount: 1 }); // INSERT ledger RETURNING id

    const res = await fireWebhook();
    expect(res.status).toBe(200);
    expect(mockEnqueueTriggered).toHaveBeenCalledTimes(1);
    expect(mockEnqueueTriggered).toHaveBeenCalledWith(
      expect.anything(),
      "payment_succeeded",
      { userId: 42, bookingId: 10 },
    );
  });

  it("does NOT re-fire on a duplicate charge (ON CONFLICT → rowCount 0)", async () => {
    stubConstructWebhookEvent.mockReturnValueOnce(
      makeWebhookEvent("checkout.session.completed", {
        id: "cs_pay_dup",
        amount_total: 399,
        metadata: { bookingId: "10", userId: "42" },
      }),
    );
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 }); // conflict — nothing inserted

    const res = await fireWebhook();
    expect(res.status).toBe(200);
    expect(mockEnqueueTriggered).not.toHaveBeenCalled();
  });

  it("fires payment_succeeded (voucher ctx, no bookingId) on first-time voucher payment", async () => {
    stubConstructWebhookEvent.mockReturnValueOnce(
      makeWebhookEvent("checkout.session.completed", {
        id: "cs_voucher_1",
        metadata: { type: "voucher", voucherCode: "GIFT10", userId: "42" },
      }),
    );
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 1 }); // UPDATE vouchers (paid_at flip)

    const res = await fireWebhook();
    expect(res.status).toBe(200);
    expect(mockEnqueueTriggered).toHaveBeenCalledWith(
      expect.anything(),
      "payment_succeeded",
      { userId: 42, bookingId: null },
    );
  });

  it("does NOT fire when a voucher was already paid (UPDATE rowCount 0)", async () => {
    stubConstructWebhookEvent.mockReturnValueOnce(
      makeWebhookEvent("checkout.session.completed", {
        id: "cs_voucher_dup",
        metadata: { type: "voucher", voucherCode: "GIFT10", userId: "42" },
      }),
    );
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 });

    const res = await fireWebhook();
    expect(res.status).toBe(200);
    expect(mockEnqueueTriggered).not.toHaveBeenCalled();
  });

  it("a THROWING trigger never breaks the webhook (still 200)", async () => {
    stubConstructWebhookEvent.mockReturnValueOnce(
      makeWebhookEvent("checkout.session.completed", {
        id: "cs_pay_boom",
        amount_total: 399,
        metadata: { bookingId: "10", userId: "42" },
      }),
    );
    mockQuery.mockResolvedValueOnce({ rows: [{ id: 1 }], rowCount: 1 });
    // Synchronous throw from the trigger — the call-site try/catch must swallow it.
    mockEnqueueTriggered.mockImplementationOnce(() => {
      throw new Error("enqueue exploded");
    });

    const res = await fireWebhook();
    expect(res.status).toBe(200);
    expect(res.body.received).toBe(true);
  });
});

// ─── POST /billing/refund/:bookingId ───────────────────────────────────────

describe("POST /billing/refund/:bookingId (admin)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    stubVerify.mockResolvedValue({ uid: "admin-uid" });
  });

  it("appends a refund ledger row for an existing charge", async () => {
    // charge lookup
    mockQuery.mockResolvedValueOnce({
      rows: [{ user_id: 42, amount_eur: "3.99" }],
      rowCount: 1
    });
    // insert refund row
    mockQuery.mockResolvedValueOnce({ rows: [{ id: 5 }], rowCount: 1 });

    const res = await request(app)
      .post("/billing/refund/10")
      .set("Authorization", "Bearer tok");

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, alreadyRefunded: false });
    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining("INSERT INTO billing_ledger"),
      [42, 10, "3.99", "refund_manual_10"]
    );
  });

  it("is idempotent — second refund call returns alreadyRefunded: true", async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [{ user_id: 42, amount_eur: "3.99" }],
      rowCount: 1
    });
    // ON CONFLICT DO NOTHING → rowCount 0
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 });

    const res = await request(app)
      .post("/billing/refund/10")
      .set("Authorization", "Bearer tok");

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, alreadyRefunded: true });
  });

  it("returns 404 when no charge exists for the booking", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 });

    const res = await request(app)
      .post("/billing/refund/999")
      .set("Authorization", "Bearer tok");

    expect(res.status).toBe(404);
    expect(res.body.error).toBe("no_charge_found");
  });

  it("returns 403 for non-admin users", async () => {
    stubVerify.mockResolvedValue({ uid: "regular-user" });

    const res = await request(app)
      .post("/billing/refund/10")
      .set("Authorization", "Bearer tok");

    expect(res.status).toBe(403);
  });

  it("returns 400 for a non-numeric booking ID", async () => {
    const res = await request(app)
      .post("/billing/refund/not-a-number")
      .set("Authorization", "Bearer tok");

    expect(res.status).toBe(400);
    expect(res.body.error).toBe("invalid_id");
  });
});
