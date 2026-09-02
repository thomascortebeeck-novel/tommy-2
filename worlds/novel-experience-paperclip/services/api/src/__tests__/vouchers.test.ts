/**
 * Voucher route tests — no live Postgres, no network.
 * @novel/db is fully mocked; verifyToken is an injected stub.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";
import { createApp, type AppDeps } from "../app.js";

vi.mock("@novel/db", () => {
  const mockQuery = vi.fn();
  return {
    query: mockQuery,
    withTransaction: vi.fn(),
    getPool: vi.fn(),
    closePool: vi.fn(),
    fixtures: {},
  };
});

vi.mock("../lib/notifySlack.js", () => ({ notifySlack: vi.fn() }));

import { query } from "@novel/db";
const mockQuery = query as ReturnType<typeof vi.fn>;

const stubVerify = vi.fn().mockResolvedValue({ uid: "user-1", email: "test@example.com" });
const stubDispatch = vi.fn();

function makeApp(overrides?: Partial<AppDeps>) {
  return createApp({
    verifyToken: stubVerify,
    dispatch: stubDispatch,
    adminUids: ["admin-uid"],
    ...overrides,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
});

// ---------------------------------------------------------------------------

describe("POST /vouchers", () => {
  it("creates a voucher and returns { code, url: null } when Stripe is unconfigured", async () => {
    // getUserId returns 42
    mockQuery.mockResolvedValueOnce({ rowCount: 1, rows: [{ user_id: 42 }] });
    // INSERT voucher
    mockQuery.mockResolvedValueOnce({ rowCount: 1, rows: [] });

    const app = makeApp();
    const res = await request(app)
      .post("/vouchers")
      .set("Authorization", "Bearer tok")
      .send({ bookingType: "multi" });

    expect(res.status).toBe(201);
    expect(res.body.code).toMatch(/^GIFT-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
    expect(res.body.url).toBeNull();
  });

  it("returns url from createVoucherCheckoutSession when Stripe is configured", async () => {
    mockQuery.mockResolvedValueOnce({ rowCount: 1, rows: [{ user_id: 7 }] });
    mockQuery.mockResolvedValueOnce({ rowCount: 1, rows: [] });

    const app = makeApp({
      createVoucherCheckoutSession: vi.fn().mockResolvedValue("https://checkout.stripe.com/test"),
    });
    const res = await request(app)
      .post("/vouchers")
      .set("Authorization", "Bearer tok")
      .send({ bookingType: "themed", giftMessage: "Surprise!" });

    expect(res.status).toBe(201);
    expect(res.body.url).toBe("https://checkout.stripe.com/test");
  });

  it("returns 422 for an invalid bookingType", async () => {
    const app = makeApp();
    const res = await request(app)
      .post("/vouchers")
      .set("Authorization", "Bearer tok")
      .send({ bookingType: "deluxe" });

    expect(res.status).toBe(422);
  });

  it("returns 401 when no auth token", async () => {
    const app = makeApp();
    const res = await request(app).post("/vouchers").send({ bookingType: "multi" });
    expect(res.status).toBe(401);
  });
});

// ---------------------------------------------------------------------------

describe("POST /vouchers/redeem", () => {
  const VALID_CODE = "GIFT-ABCD-EFGH";

  it("redeems a paid, unredeemed voucher and returns { bookingType } (G4)", async () => {
    // getUserId => redeemer id 99
    mockQuery.mockResolvedValueOnce({ rowCount: 1, rows: [{ user_id: 99 }] });
    // SELECT voucher
    mockQuery.mockResolvedValueOnce({
      rowCount: 1,
      rows: [{ id: 1, buyer_user_id: 42, booking_type: "themed", budget_tier: null, paid_at: "2026-01-01", redeemed_at: null }],
    });
    // UPDATE redeem
    mockQuery.mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 1 }] });

    const app = makeApp();
    const res = await request(app)
      .post("/vouchers/redeem")
      .set("Authorization", "Bearer tok")
      .send({ code: VALID_CODE });

    expect(res.status).toBe(200);
    expect(res.body.bookingType).toBe("themed");
  });

  it("returns 404 for unknown code", async () => {
    mockQuery.mockResolvedValueOnce({ rowCount: 1, rows: [{ user_id: 99 }] });
    mockQuery.mockResolvedValueOnce({ rowCount: 0, rows: [] });

    const app = makeApp();
    const res = await request(app)
      .post("/vouchers/redeem")
      .set("Authorization", "Bearer tok")
      .send({ code: "GIFT-XXXX-XXXX" });

    expect(res.status).toBe(404);
    expect(res.body.error).toBe("voucher_not_found");
  });

  it("returns 402 for unpaid voucher", async () => {
    mockQuery.mockResolvedValueOnce({ rowCount: 1, rows: [{ user_id: 99 }] });
    mockQuery.mockResolvedValueOnce({
      rowCount: 1,
      rows: [{ id: 1, buyer_user_id: 42, booking_type: "multi", budget_tier: null, paid_at: null, redeemed_at: null }],
    });

    const app = makeApp();
    const res = await request(app)
      .post("/vouchers/redeem")
      .set("Authorization", "Bearer tok")
      .send({ code: VALID_CODE });

    expect(res.status).toBe(402);
    expect(res.body.error).toBe("voucher_not_paid");
  });

  it("returns 409 for already-redeemed voucher", async () => {
    mockQuery.mockResolvedValueOnce({ rowCount: 1, rows: [{ user_id: 99 }] });
    mockQuery.mockResolvedValueOnce({
      rowCount: 1,
      rows: [{ id: 1, buyer_user_id: 42, booking_type: "multi", budget_tier: null, paid_at: "2026-01-01", redeemed_at: "2026-01-02" }],
    });

    const app = makeApp();
    const res = await request(app)
      .post("/vouchers/redeem")
      .set("Authorization", "Bearer tok")
      .send({ code: VALID_CODE });

    expect(res.status).toBe(409);
  });

  it("returns 422 when buyer tries to redeem own voucher", async () => {
    // Same user_id as buyer_user_id
    mockQuery.mockResolvedValueOnce({ rowCount: 1, rows: [{ user_id: 42 }] });
    mockQuery.mockResolvedValueOnce({
      rowCount: 1,
      rows: [{ id: 1, buyer_user_id: 42, booking_type: "multi", budget_tier: null, paid_at: "2026-01-01", redeemed_at: null }],
    });

    const app = makeApp();
    const res = await request(app)
      .post("/vouchers/redeem")
      .set("Authorization", "Bearer tok")
      .send({ code: VALID_CODE });

    expect(res.status).toBe(422);
    expect(res.body.error).toBe("cannot_redeem_own_voucher");
  });
});

// ---------------------------------------------------------------------------

describe("GET /vouchers/:code/preview", () => {
  it("returns budget tier + paid/redeemed flags for a known code", async () => {
    mockQuery.mockResolvedValueOnce({
      rowCount: 1,
      rows: [{ booking_type: null, budget_tier: 4, paid_at: "2026-01-01", redeemed_at: null }],
    });

    const app = makeApp();
    const res = await request(app).get("/vouchers/GIFT-ABCD-EFGH/preview");

    expect(res.status).toBe(200);
    // Legacy tier-4 voucher (booking_type NULL) maps onto the themed product.
    expect(res.body).toMatchObject({ bookingType: "themed", paid: true, redeemed: false });
  });

  it("returns 404 for unknown code", async () => {
    mockQuery.mockResolvedValueOnce({ rowCount: 0, rows: [] });

    const app = makeApp();
    const res = await request(app).get("/vouchers/GIFT-UNKN-OWNN/preview");

    expect(res.status).toBe(404);
  });
});
