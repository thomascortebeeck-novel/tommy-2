/**
 * API route tests — no live Postgres, no network.
 * @novel/db is fully mocked; verifyToken and dispatch are injected stubs.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";
import { createApp, type AppDeps } from "../app.js";
import { assertAudienceSendAllowed } from "@novel/shared";
import { _clearErrorBuffer, recordApiError } from "../lib/error-buffer.js";

// ─── Mock @novel/db ────────────────────────────────────────────────────────
vi.mock("@novel/db", () => {
  const mockQuery = vi.fn();
  const mockWithTransaction = vi.fn();
  return {
    query: mockQuery,
    withTransaction: mockWithTransaction,
    getPool: vi.fn(),
    closePool: vi.fn(),
    fixtures: {}
  };
});

// Silence fire-and-forget email calls; the real Resend path never runs in tests
// (no RESEND_API_KEY set), but mocking avoids console noise from the DB stub gap.
vi.mock("../lib/mailer.js", () => ({ sendEmail: vi.fn().mockResolvedValue(undefined) }));

import { query, withTransaction } from "@novel/db";
const mockQuery = query as ReturnType<typeof vi.fn>;
const mockWithTransaction = withTransaction as ReturnType<typeof vi.fn>;

// ─── Helpers ───────────────────────────────────────────────────────────────

function nextFriday(): string {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  // Advance at least MIN_LEAD_DAYS (5) + some buffer
  d.setUTCDate(d.getUTCDate() + 6);
  // Nudge to Friday (5)
  while (d.getUTCDay() !== 5) d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

function nextSaturday(): string {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() + 6);
  while (d.getUTCDay() !== 6) d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

/** A date that is only 2 days away — fails lead-time check */
function tooSoonDate(): string {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() + 2);
  return d.toISOString().slice(0, 10);
}

/** A future weekday (Mon-Thu) that is far enough out */
function futureWednesday(): string {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() + 7);
  while (d.getUTCDay() !== 3) d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

const BASE_BOOKING = {
  type: "single",
  groupSize: 2,
  budgetTier: 3,
  startTimePref: "20:00",
  language: "nl",
  maxDistanceKm: 20,
  travelMode: "car",
  slots: [{ slotType: "activity" }]
};

// ─── App factory ───────────────────────────────────────────────────────────

const stubVerify = vi.fn().mockResolvedValue({ uid: "user-1", email: "test@example.com" });
const stubDispatch = vi.fn();

function makeApp(overrides?: Partial<AppDeps>) {
  return createApp({
    verifyToken: stubVerify,
    dispatch: stubDispatch,
    adminUids: ["admin-uid"],
    ...overrides
  });
}

const app = makeApp();

// ─── Tests ─────────────────────────────────────────────────────────────────

describe("GET /healthz", () => {
  it("returns 200 with ok:true and service:api", async () => {
    const res = await request(app).get("/healthz");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true, service: "api" });
  });
});

describe("Security headers (NOVA-77)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    stubVerify.mockResolvedValue({ uid: "user-1" });
    mockQuery.mockResolvedValue({ rows: [{ occasion_id: 1, name: "X", slug: "x" }], rowCount: 1 });
  });

  // Run the contract against a public route and an authed route.
  const routes = [
    ["GET /healthz", () => request(app).get("/healthz")],
    ["GET /browse/taxonomy", () => request(app).get("/browse/taxonomy").set("Authorization", "Bearer tok")],
  ] as const;

  for (const [label, send] of routes) {
    it(`sets the hardening headers on ${label}`, async () => {
      const res = await send();

      expect(res.headers["content-security-policy"]).toContain("frame-ancestors 'none'");
      expect(res.headers["content-security-policy"]).toContain("default-src 'none'");
      expect(res.headers["x-content-type-options"]).toBe("nosniff");
      expect(res.headers["x-frame-options"]).toBe("DENY");
      expect(res.headers["referrer-policy"]).toBe("no-referrer");
      expect(res.headers["strict-transport-security"]).toContain("max-age=63072000");
      expect(res.headers["strict-transport-security"]).toContain("includeSubDomains");
      // Express's framework-fingerprint header must not leak.
      expect(res.headers["x-powered-by"]).toBeUndefined();
    });
  }
});

describe("POST /bookings", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    stubVerify.mockResolvedValue({ uid: "user-1", email: "test@example.com" });

    // user+terms query returns accepted user (NOVA-3867 gate)
    mockQuery.mockResolvedValue({ rows: [{ user_id: 42, terms_accepted_at: "2026-01-01T00:00:00Z" }], rowCount: 1 });

    // withTransaction calls the callback and returns bookingId
    mockWithTransaction.mockImplementation(async (fn: (c: unknown) => Promise<unknown>) => {
      const fakeClient = {
        query: vi.fn().mockResolvedValue({ rows: [{ booking_id: 99 }], rowCount: 1 })
      };
      return fn(fakeClient);
    });
  });

  it("rejects with 422 {error:'lead_time'} when date < 5 days out", async () => {
    const res = await request(app)
      .post("/bookings")
      .set("Authorization", "Bearer tok")
      .send({ ...BASE_BOOKING, date: tooSoonDate() });

    expect(res.status).toBe(422);
    expect(res.body.error).toBe("lead_time");
  });

  it("rejects with 422 {error:'weekday'} when date is not Fri/Sat", async () => {
    const res = await request(app)
      .post("/bookings")
      .set("Authorization", "Bearer tok")
      .send({ ...BASE_BOOKING, date: futureWednesday() });

    expect(res.status).toBe(422);
    expect(res.body.error).toBe("weekday");
  });

  it("creates booking on valid Friday and dispatches match task", async () => {
    const res = await request(app)
      .post("/bookings")
      .set("Authorization", "Bearer tok")
      .send({ ...BASE_BOOKING, date: nextFriday() });

    expect(res.status).toBe(201);
    expect(res.body).toHaveProperty("bookingId");
    expect(stubDispatch).toHaveBeenCalledWith("match", expect.any(Number));
  });

  it("creates booking on valid Saturday", async () => {
    const res = await request(app)
      .post("/bookings")
      .set("Authorization", "Bearer tok")
      .send({ ...BASE_BOOKING, date: nextSaturday() });

    expect(res.status).toBe(201);
    expect(res.body).toHaveProperty("bookingId");
  });

  it("persists audienceType — zod default 'couple', explicit value wins (operator 2026-07-22)", async () => {
    const insertParams: unknown[][] = [];
    mockWithTransaction.mockImplementation(async (fn: (c: unknown) => Promise<unknown>) => {
      const fakeClient = {
        query: vi.fn().mockImplementation((text: string, params?: unknown[]) => {
          if (/INSERT INTO bookings/.test(text)) insertParams.push(params ?? []);
          return Promise.resolve({ rows: [{ booking_id: 99 }], rowCount: 1 });
        }),
      };
      return fn(fakeClient);
    });

    // Distinct uids per request: the booking rate limiter buckets per user and
    // its in-process state spans the test file — reusing user-1 here would
    // starve later describes into 429s.
    stubVerify.mockResolvedValue({ uid: "user-aud-1", email: "aud@example.com" });
    // Older clients omit the field → the schema default lands in the insert.
    const r1 = await request(app)
      .post("/bookings")
      .set("Authorization", "Bearer tok")
      .send({ ...BASE_BOOKING, date: nextFriday() });
    expect(r1.status).toBe(201);
    expect(insertParams[0]).toContain("couple");

    stubVerify.mockResolvedValue({ uid: "user-aud-2", email: "aud@example.com" });
    const r2 = await request(app)
      .post("/bookings")
      .set("Authorization", "Bearer tok")
      .send({ ...BASE_BOOKING, date: nextFriday(), audienceType: "colleagues" });
    expect(r2.status).toBe(201);
    expect(insertParams[1]).toContain("colleagues");

    // Junk values never reach the DB.
    stubVerify.mockResolvedValue({ uid: "user-aud-3", email: "aud@example.com" });
    const r3 = await request(app)
      .post("/bookings")
      .set("Authorization", "Bearer tok")
      .send({ ...BASE_BOOKING, date: nextFriday(), audienceType: "wedding" });
    expect(r3.status).toBe(422);
  });

  it("persists city — zod default 'antwerp', explicit value ok, junk 422s (spec H2)", async () => {
    const insertParams: unknown[][] = [];
    mockWithTransaction.mockImplementation(async (fn: (c: unknown) => Promise<unknown>) => {
      const fakeClient = {
        query: vi.fn().mockImplementation((text: string, params?: unknown[]) => {
          if (/INSERT INTO bookings/.test(text)) insertParams.push(params ?? []);
          return Promise.resolve({ rows: [{ booking_id: 99 }], rowCount: 1 });
        }),
      };
      return fn(fakeClient);
    });

    stubVerify.mockResolvedValue({ uid: "user-city-1", email: "city@example.com" });
    // Older clients omit the field → the schema default lands in the insert.
    const r1 = await request(app)
      .post("/bookings")
      .set("Authorization", "Bearer tok")
      .send({ ...BASE_BOOKING, date: nextFriday() });
    expect(r1.status).toBe(201);
    expect(insertParams[0]).toContain("antwerp");

    stubVerify.mockResolvedValue({ uid: "user-city-2", email: "city@example.com" });
    const r2 = await request(app)
      .post("/bookings")
      .set("Authorization", "Bearer tok")
      .send({ ...BASE_BOOKING, date: nextFriday(), city: "antwerp" });
    expect(r2.status).toBe(201);
    expect(insertParams[1]).toContain("antwerp");

    // Only launch cities pass the enum — the guard that widens at city #2.
    stubVerify.mockResolvedValue({ uid: "user-city-3", email: "city@example.com" });
    const r3 = await request(app)
      .post("/bookings")
      .set("Authorization", "Bearer tok")
      .send({ ...BASE_BOOKING, date: nextFriday(), city: "brussels" });
    expect(r3.status).toBe(422);
  });
});

describe("POST /bookings — weekend slot capacity (NOVA-75)", () => {
  // A fakeClient that models a single (date, start_time) window holding `capacity`
  // couples. The conditional UPDATE only "succeeds" while booked < capacity — the
  // same outcome the row-locked SQL produces when two couples race the last unit.
  function inventoryTransaction(capacity: number) {
    let booked = 0;
    return async (fn: (c: unknown) => Promise<unknown>) => {
      const client = {
        query: vi.fn(async (text: string) => {
          if (/INSERT INTO slot_inventory/.test(text)) return { rows: [], rowCount: 0 };
          if (/UPDATE slot_inventory/.test(text)) {
            if (booked < capacity) {
              booked += 1;
              return { rows: [{ slot_inventory_id: 1 }], rowCount: 1 };
            }
            return { rows: [], rowCount: 0 }; // window full → reserve matches no row
          }
          if (/INSERT INTO bookings/.test(text)) return { rows: [{ booking_id: 99 }], rowCount: 1 };
          return { rows: [], rowCount: 1 }; // booking_slots etc.
        })
      };
      return fn(client);
    };
  }

  beforeEach(() => {
    vi.clearAllMocks();
    stubVerify.mockResolvedValue({ uid: "user-1", email: "test@example.com" });
    mockQuery.mockResolvedValue({ rows: [{ user_id: 42, terms_accepted_at: "2026-01-01T00:00:00Z" }], rowCount: 1 });
  });

  it("returns 409 {error:'fully_booked'} when the window has no remaining capacity", async () => {
    mockWithTransaction.mockImplementation(inventoryTransaction(0));

    const res = await request(app)
      .post("/bookings")
      .set("Authorization", "Bearer tok")
      .send({ ...BASE_BOOKING, date: nextFriday() });

    expect(res.status).toBe(409);
    expect(res.body.error).toBe("fully_booked");
    expect(res.body.startTime).toBe("20:00");
    expect(stubDispatch).not.toHaveBeenCalled();
  });

  it("lets the first couple take the last unit but blocks the second (conflict-safe race)", async () => {
    // Shared inventory of 1 unit across both requests — the loser re-evaluates the
    // committed count, matches no row, and is told the window is full.
    mockWithTransaction.mockImplementation(inventoryTransaction(1));
    const date = nextSaturday();

    const first = await request(app)
      .post("/bookings")
      .set("Authorization", "Bearer tok")
      .send({ ...BASE_BOOKING, date });
    const second = await request(app)
      .post("/bookings")
      .set("Authorization", "Bearer tok")
      .send({ ...BASE_BOOKING, date });

    expect(first.status).toBe(201);
    expect(first.body).toHaveProperty("bookingId");
    expect(second.status).toBe(409);
    expect(second.body.error).toBe("fully_booked");
    // Only the winning booking dispatches a match task.
    expect(stubDispatch).toHaveBeenCalledTimes(1);
  });
});

// ── POST /bookings — preferred-entity persistence (J2, spec D2) ─────────────

describe("POST /bookings — preferred entity (J2)", () => {
  // Own app with roomy booking limits: the module-level `app` shares one
  // rate-limiter store across the whole file, and these extra POSTs would
  // otherwise trip the 10/min per-user cap for the describes below.
  const j2App = makeApp({
    rateLimits: {
      booking: {
        perIp: { windowMs: 60_000, max: 1000 },
        perUser: { windowMs: 60_000, max: 1000 },
        maxBodyBytes: 16 * 1024
      }
    }
  });

  /** Transaction stub that records every booking_slots INSERT's params. */
  function slotCapturingTransaction(slotInserts: unknown[][]) {
    return async (fn: (c: unknown) => Promise<unknown>) => {
      const client = {
        query: vi.fn(async (text: string, params: unknown[]) => {
          if (/INSERT INTO slot_inventory/.test(text)) return { rows: [], rowCount: 0 };
          if (/UPDATE slot_inventory/.test(text)) {
            return { rows: [{ slot_inventory_id: 1 }], rowCount: 1 };
          }
          if (/INSERT INTO bookings\s/.test(text)) return { rows: [{ booking_id: 99 }], rowCount: 1 };
          if (/INSERT INTO booking_slots/.test(text)) {
            slotInserts.push(params);
            return { rows: [], rowCount: 1 };
          }
          return { rows: [], rowCount: 1 };
        })
      };
      return fn(client);
    };
  }

  beforeEach(() => {
    vi.clearAllMocks();
    stubVerify.mockResolvedValue({ uid: "user-1", email: "test@example.com" });
    mockQuery.mockResolvedValue({
      rows: [{ user_id: 42, terms_accepted_at: "2026-01-01T00:00:00Z" }],
      rowCount: 1
    });
  });

  it("persists preferred_entity_id on the slot of the matching type (multi)", async () => {
    const slotInserts: unknown[][] = [];
    mockWithTransaction.mockImplementation(slotCapturingTransaction(slotInserts));

    const res = await request(j2App)
      .post("/bookings")
      .set("Authorization", "Bearer tok")
      .send({
        ...BASE_BOOKING,
        type: "multi",
        slots: [
          { slotType: "activity" },
          { slotType: "restaurant" }
        ],
        preferredEntity: { slotType: "restaurant", entityId: 55 },
        date: nextFriday()
      });

    expect(res.status).toBe(201);
    expect(slotInserts).toHaveLength(2);
    // [booking_id, slot_type, chosen_category, preferred_entity_id]
    expect(slotInserts[0]).toEqual([99, "activity", null, null]);
    expect(slotInserts[1]).toEqual([99, "restaurant", null, 55]);
  });

  it("leaves preferred_entity_id null when no preferredEntity is sent", async () => {
    const slotInserts: unknown[][] = [];
    mockWithTransaction.mockImplementation(slotCapturingTransaction(slotInserts));

    const res = await request(j2App)
      .post("/bookings")
      .set("Authorization", "Bearer tok")
      .send({ ...BASE_BOOKING, date: nextFriday() });

    expect(res.status).toBe(201);
    expect(slotInserts).toHaveLength(1);
    expect(slotInserts[0]![3]).toBeNull();
  });

  it("rejects with 422 when preferredEntity.slotType matches no slot", async () => {
    const res = await request(j2App)
      .post("/bookings")
      .set("Authorization", "Bearer tok")
      .send({
        ...BASE_BOOKING,
        preferredEntity: { slotType: "restaurant", entityId: 55 },
        date: nextFriday()
      });

    expect(res.status).toBe(422);
    expect(res.body.error).toBe("validation");
  });
});

describe("GET /bookings/:id", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    stubVerify.mockResolvedValue({ uid: "user-1" });
  });

  it("returns 404 when booking is owned by a different user", async () => {
    // getUserId resolves to user 42
    mockQuery
      .mockResolvedValueOnce({ rows: [{ user_id: 42 }], rowCount: 1 }) // getUserId
      .mockResolvedValueOnce({ rows: [], rowCount: 0 }); // booking lookup (not found for user 42)

    const res = await request(app)
      .get("/bookings/999")
      .set("Authorization", "Bearer tok");

    expect(res.status).toBe(404);
  });

  it("returns booking data when owned by caller", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ user_id: 42 }], rowCount: 1 }) // getUserId
      .mockResolvedValueOnce({
        rows: [{ booking_id: 10, status: "queued", type: "single", group_size: 2, date: "2099-01-07" }],
        rowCount: 1
      }) // booking lookup
      .mockResolvedValueOnce({ rows: [], rowCount: 0 }) // slots
      .mockResolvedValueOnce({ rows: [{ count: "3" }], rowCount: 1 }); // candidates

    const res = await request(app)
      .get("/bookings/10")
      .set("Authorization", "Bearer tok");

    expect(res.status).toBe(200);
    expect(res.body.status).toBe("queued");
    expect(res.body.candidateCount).toBe(3);
  });
});

describe("POST /admin/bookings/:id/approve", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    stubVerify.mockResolvedValue({ uid: "admin-uid" });
  });

  it("returns 409 when booking is not in awaiting_approval state", async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [{ booking_id: 5, status: "queued" }],
      rowCount: 1
    });

    const res = await request(app)
      .post("/admin/bookings/5/approve")
      .set("Authorization", "Bearer tok");

    expect(res.status).toBe(409);
    expect(res.body.error).toBe("wrong_state");
  });

  it("approves booking in awaiting_approval and dispatches orchestrate", async () => {
    mockQuery
      .mockResolvedValueOnce({
        rows: [{ booking_id: 5, status: "awaiting_approval" }],
        rowCount: 1
      })
      .mockResolvedValueOnce({ rows: [], rowCount: 1 }); // UPDATE

    const res = await request(app)
      .post("/admin/bookings/5/approve")
      .set("Authorization", "Bearer tok");

    expect(res.status).toBe(200);
    expect(res.body.status).toBe("approved");
    expect(stubDispatch).toHaveBeenCalledWith("orchestrate", 5);
  });

  it("returns 403 for non-admin users", async () => {
    stubVerify.mockResolvedValue({ uid: "regular-user" });

    const res = await request(app)
      .post("/admin/bookings/5/approve")
      .set("Authorization", "Bearer tok");

    expect(res.status).toBe(403);
  });
});

describe("POST /admin/bookings/:id/reject (NOVA-4)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    stubVerify.mockResolvedValue({ uid: "admin-uid" });
  });

  it("returns 409 when booking is not in awaiting_approval state", async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [{ booking_id: 5, status: "approved" }],
      rowCount: 1
    });

    const res = await request(app)
      .post("/admin/bookings/5/reject")
      .set("Authorization", "Bearer tok")
      .send({ action: "cancel" });

    expect(res.status).toBe(409);
    expect(res.body.error).toBe("wrong_state");
  });

  it("returns 404 when booking does not exist", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 });

    const res = await request(app)
      .post("/admin/bookings/777/reject")
      .set("Authorization", "Bearer tok");

    expect(res.status).toBe(404);
  });

  it("cancels an awaiting_approval booking (default action) and does not dispatch", async () => {
    mockQuery
      .mockResolvedValueOnce({
        rows: [{ booking_id: 5, status: "awaiting_approval" }],
        rowCount: 1
      })
      .mockResolvedValueOnce({ rows: [], rowCount: 1 }); // UPDATE

    const res = await request(app)
      .post("/admin/bookings/5/reject")
      .set("Authorization", "Bearer tok")
      .send({});

    expect(res.status).toBe(200);
    expect(res.body.status).toBe("cancelled");
    expect(res.body.action).toBe("cancel");
    expect(stubDispatch).not.toHaveBeenCalled();
  });

  it("gates re-match with 501 until awaiting_approval → matching is signed off (§5.2)", async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [{ booking_id: 5, status: "awaiting_approval" }],
      rowCount: 1
    });

    const res = await request(app)
      .post("/admin/bookings/5/reject")
      .set("Authorization", "Bearer tok")
      .send({ action: "rematch" });

    expect(res.status).toBe(501);
    expect(res.body.error).toBe("rematch_not_enabled");
    expect(stubDispatch).not.toHaveBeenCalled();
  });

  it("returns 403 for non-admin users", async () => {
    stubVerify.mockResolvedValue({ uid: "regular-user" });

    const res = await request(app)
      .post("/admin/bookings/5/reject")
      .set("Authorization", "Bearer tok")
      .send({ action: "cancel" });

    expect(res.status).toBe(403);
  });
});

describe("POST /bookings/:id/review (NOVA-10)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    stubVerify.mockResolvedValue({ uid: "user-1" });
  });

  it("creates a review for a completed booking owned by the caller", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ user_id: 42 }], rowCount: 1 }) // getUserId
      .mockResolvedValueOnce({ rows: [{ status: "completed" }], rowCount: 1 }) // booking
      .mockResolvedValueOnce({ rows: [{ review_id: 7 }], rowCount: 1 }); // insert

    const res = await request(app)
      .post("/bookings/10/review")
      .set("Authorization", "Bearer tok")
      .send({ rating: 5, comment: "Geweldig!", language: "nl" });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ reviewId: 7, bookingId: 10 });
  });

  it("returns 409 not_completed when the booking has not reached completed", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ user_id: 42 }], rowCount: 1 }) // getUserId
      .mockResolvedValueOnce({ rows: [{ status: "confirmed" }], rowCount: 1 }); // booking

    const res = await request(app)
      .post("/bookings/10/review")
      .set("Authorization", "Bearer tok")
      .send({ rating: 4 });

    expect(res.status).toBe(409);
    expect(res.body.error).toBe("not_completed");
  });

  it("returns 404 when the booking is not owned by the caller", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ user_id: 42 }], rowCount: 1 }) // getUserId
      .mockResolvedValueOnce({ rows: [], rowCount: 0 }); // booking not found for user

    const res = await request(app)
      .post("/bookings/999/review")
      .set("Authorization", "Bearer tok")
      .send({ rating: 3 });

    expect(res.status).toBe(404);
  });

  it("returns 409 already_reviewed when a review already exists (append-only)", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ user_id: 42 }], rowCount: 1 }) // getUserId
      .mockResolvedValueOnce({ rows: [{ status: "completed" }], rowCount: 1 }) // booking
      .mockResolvedValueOnce({ rows: [], rowCount: 0 }); // ON CONFLICT DO NOTHING

    const res = await request(app)
      .post("/bookings/10/review")
      .set("Authorization", "Bearer tok")
      .send({ rating: 5 });

    expect(res.status).toBe(409);
    expect(res.body.error).toBe("already_reviewed");
  });

  it("returns 422 on an out-of-range rating", async () => {
    const res = await request(app)
      .post("/bookings/10/review")
      .set("Authorization", "Bearer tok")
      .send({ rating: 9 });

    expect(res.status).toBe(422);
  });
});

describe("PUT /admin/bookings/:id/dayof-plan (J6, spec D7)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    stubVerify.mockResolvedValue({ uid: "admin-uid" });
  });

  const VALID_PLAN = {
    legs: [
      { beforeFacts: 2, afterGameOffer: false },
      { beforeFacts: 0, afterGameOffer: true },
    ],
  };

  it("validates against the shared Zod schema and persists the plan", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ booking_id: 5 }], rowCount: 1 });

    const res = await request(app)
      .put("/admin/bookings/5/dayof-plan")
      .set("Authorization", "Bearer tok")
      .send({ dayofPlan: VALID_PLAN });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, bookingId: 5, dayofPlan: VALID_PLAN });
    // Parameterized UPDATE writing the serialized plan JSONB.
    const [sql, params] = mockQuery.mock.calls[0]!;
    expect(sql).toContain("UPDATE bookings SET dayof_plan = $1 WHERE booking_id = $2");
    expect(params).toEqual([JSON.stringify(VALID_PLAN), 5]);
  });

  it("accepts dayofPlan: null to clear the plan (falls back to the default)", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ booking_id: 5 }], rowCount: 1 });

    const res = await request(app)
      .put("/admin/bookings/5/dayof-plan")
      .set("Authorization", "Bearer tok")
      .send({ dayofPlan: null });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, bookingId: 5, dayofPlan: null });
    const [, params] = mockQuery.mock.calls[0]!;
    expect(params).toEqual([null, 5]);
  });

  it("rejects beforeFacts above the 3-per-position cap with 422", async () => {
    const res = await request(app)
      .put("/admin/bookings/5/dayof-plan")
      .set("Authorization", "Bearer tok")
      .send({ dayofPlan: { legs: [{ beforeFacts: 4, afterGameOffer: false }] } });

    expect(res.status).toBe(422);
    expect(res.body.error).toBe("validation");
    expect(mockQuery).not.toHaveBeenCalled();
  });

  it("rejects a malformed plan shape with 422", async () => {
    const res = await request(app)
      .put("/admin/bookings/5/dayof-plan")
      .set("Authorization", "Bearer tok")
      .send({ dayofPlan: { legs: [] } });

    expect(res.status).toBe(422);
    expect(mockQuery).not.toHaveBeenCalled();
  });

  it("returns 404 for an unknown booking", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 });

    const res = await request(app)
      .put("/admin/bookings/999/dayof-plan")
      .set("Authorization", "Bearer tok")
      .send({ dayofPlan: VALID_PLAN });

    expect(res.status).toBe(404);
  });

  it("returns 400 for a non-numeric id", async () => {
    const res = await request(app)
      .put("/admin/bookings/abc/dayof-plan")
      .set("Authorization", "Bearer tok")
      .send({ dayofPlan: VALID_PLAN });

    expect(res.status).toBe(400);
  });

  it("returns 403 for non-admin users", async () => {
    stubVerify.mockResolvedValue({ uid: "regular-user" });

    const res = await request(app)
      .put("/admin/bookings/5/dayof-plan")
      .set("Authorization", "Bearer tok")
      .send({ dayofPlan: VALID_PLAN });

    expect(res.status).toBe(403);
  });
});

describe("GET /admin/reviews (NOVA-10)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    stubVerify.mockResolvedValue({ uid: "admin-uid" });
  });

  it("returns recent reviews and per-venue aggregates for admins", async () => {
    mockQuery
      .mockResolvedValueOnce({
        rows: [{ review_id: 1, booking_id: 10, user_id: 42, rating: 5, comment: "Top", language: "nl", created_at: "2026-06-01" }],
        rowCount: 1
      }) // reviews
      .mockResolvedValueOnce({
        rows: [{ slot_type: "activity", entity_id: 7, review_count: 3, avg_rating: 4.5 }],
        rowCount: 1
      }); // aggregates

    const res = await request(app)
      .get("/admin/reviews")
      .set("Authorization", "Bearer tok");

    expect(res.status).toBe(200);
    expect(res.body.reviews).toHaveLength(1);
    expect(res.body.aggregates[0]).toMatchObject({ entity_id: 7, avg_rating: 4.5 });
  });

  it("returns 403 for non-admin users", async () => {
    stubVerify.mockResolvedValue({ uid: "regular-user" });
    const res = await request(app)
      .get("/admin/reviews")
      .set("Authorization", "Bearer tok");
    expect(res.status).toBe(403);
  });
});

describe("GET /browse/taxonomy (NOVA-16)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    stubVerify.mockResolvedValue({ uid: "user-1" });
  });

  it("returns DB occasions plus the fixed theme tag set", async () => {
    // Explicit queue: occasions, categories, food types, presets, category
    // card images, food-type card images (the handler's Promise.all order).
    mockQuery.mockReset();
    mockQuery
      .mockResolvedValueOnce({
        rows: [
          { occasion_id: 1, name: "Anniversary", slug: "anniversary" },
          { occasion_id: 2, name: "Birthday", slug: "birthday" }
        ],
        rowCount: 2
      })
      .mockResolvedValueOnce({ rows: [{ category: "adventure" }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [{ food_type: "italian" }], rowCount: 1 })
      .mockResolvedValueOnce({
        rows: [{ theme_id: "1", name: "Artist's Evening", slug: "artists-evening", theme_tags: ["artsy"], image_url: null }],
        rowCount: 1
      })
      .mockResolvedValueOnce({ rows: [{ key: "adventure", image_url: "https://cdn.test/taxa/category/adventure.jpg" }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [{ key: "italian", image_url: "https://cdn.test/taxa/food-type/italian.jpg" }], rowCount: 1 });

    const res = await request(app)
      .get("/browse/taxonomy")
      .set("Authorization", "Bearer tok");

    expect(res.status).toBe(200);
    expect(res.body.occasions).toHaveLength(2);
    expect(res.body.occasions[0].slug).toBe("anniversary");
    expect(res.body.themes).toContain("foodie");
    expect(res.body.themes).toContain("nightlife");
    // Booking-picker card art joins slug → image URL; themes carry image_url.
    expect(res.body.categoryImages).toEqual({ adventure: "https://cdn.test/taxa/category/adventure.jpg" });
    expect(res.body.foodTypeImages).toEqual({ italian: "https://cdn.test/taxa/food-type/italian.jpg" });
    expect(res.body.themedExperiences[0]).toMatchObject({ theme_id: 1, slug: "artists-evening", image_url: null });
  });
});

describe("GET /me/export (NOVA-22 GDPR)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    stubVerify.mockResolvedValue({ uid: "user-1" });
  });

  it("returns the caller's own quiz, booking, review and billing data", async () => {
    mockQuery
      .mockResolvedValueOnce({
        rows: [{ user_id: 42, firebase_uid: "user-1", first_name: "An", last_name: "B", email: "an@example.com", phone_verified: true, home_address: "Antwerpen", home_lat: 51.2, home_lng: 4.4, language: "nl", created_at: "2026-01-01", anonymized_at: null }],
        rowCount: 1
      }) // user
      .mockResolvedValueOnce({ rows: [{ axis_active_calm: 0.1, category_vector: {} }], rowCount: 1 }) // taste
      .mockResolvedValueOnce({ rows: [{ restriction: "gluten-free" }], rowCount: 1 }) // restrictions
      .mockResolvedValueOnce({ rows: [{ food_type: "sushi" }], rowCount: 1 }) // cuisine
      .mockResolvedValueOnce({ rows: [], rowCount: 0 }) // history
      .mockResolvedValueOnce({ rows: [{ booking_id: 10, status: "completed", notes: "surprise!" }], rowCount: 1 }) // bookings
      .mockResolvedValueOnce({ rows: [{ booking_id: 10, slot_id: 1, slot_type: "activity" }], rowCount: 1 }) // slots
      .mockResolvedValueOnce({ rows: [{ review_id: 7, booking_id: 10, rating: 5 }], rowCount: 1 }) // reviews
      .mockResolvedValueOnce({ rows: [{ id: 3, booking_id: 10, type: "charge", amount_eur: "4.99" }], rowCount: 1 }); // billing

    const res = await request(app)
      .get("/me/export")
      .set("Authorization", "Bearer tok");

    expect(res.status).toBe(200);
    expect(res.body.format).toBe("novel-experience/gdpr-export-v1");
    expect(res.body.user.user_id).toBe(42);
    expect(res.body.restrictions).toEqual(["gluten-free"]);
    expect(res.body.cuisineBlocklist).toEqual(["sushi"]);
    expect(res.body.bookings).toHaveLength(1);
    expect(res.body.reviews[0].review_id).toBe(7);
    expect(res.body.billing[0].type).toBe("charge");
    // Every query is keyed by the resolved user_id (parameterized, user-scoped).
    for (const call of mockQuery.mock.calls.slice(1)) {
      expect(call[1]).toEqual([42]);
    }
  });

  it("returns 404 when the caller has no user row", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 });

    const res = await request(app)
      .get("/me/export")
      .set("Authorization", "Bearer tok");

    expect(res.status).toBe(404);
    expect(res.body.error).toBe("user_not_found");
  });
});

describe("POST /quiz", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    stubVerify.mockResolvedValue({ uid: "user-1" });

    mockWithTransaction.mockImplementation(async (fn: (c: unknown) => Promise<unknown>) => {
      const fakeClient = {
        query: vi.fn().mockResolvedValue({ rows: [{ user_id: 42 }], rowCount: 1 })
      };
      return fn(fakeClient);
    });
  });

  it("returns 201 on valid quiz submission", async () => {
    const body = {
      axes: {
        active_calm: 0.5,
        handson_spectator: -0.3,
        novelty_comfort: 0.1,
        heady_sensory: 0.2,
        lively_intimate: -0.1
      },
      categoryVector: { outdoor: 0.8, food: 0.6 },
      restrictions: ["gluten-free"],
      cuisineBlocklist: ["sushi"]
    };

    const res = await request(app)
      .post("/quiz")
      .set("Authorization", "Bearer tok")
      .send(body);

    expect(res.status).toBe(201);
    expect(res.body.ok).toBe(true);
  });

  it("returns 422 on invalid quiz data", async () => {
    const res = await request(app)
      .post("/quiz")
      .set("Authorization", "Bearer tok")
      .send({ axes: { active_calm: 99 } }); // invalid axis value

    expect(res.status).toBe(422);
  });
});

describe("POST /waitlist (NOVA-63)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("captures a coming-soon signup (public, no auth) and returns 201", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 1 }); // INSERT ... ON CONFLICT

    const res = await request(app)
      .post("/waitlist")
      .send({ email: "An@Example.com", city: "Gent", locale: "nl" });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ ok: true, city: "Gent" });
    // Parameterized + normalized email (trimmed + lower-cased by the schema).
    expect(mockQuery).toHaveBeenCalledTimes(1);
    expect(mockQuery.mock.calls[0]?.[1]).toEqual(["an@example.com", "Gent", "nl"]);
  });

  it("is idempotent — a repeat signup still returns 201 (ON CONFLICT DO NOTHING)", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 }); // conflict → no row

    const res = await request(app)
      .post("/waitlist")
      .send({ email: "an@example.com", city: "Gent" });

    expect(res.status).toBe(201);
    expect(res.body.ok).toBe(true);
  });

  it("returns 422 on an invalid email", async () => {
    const res = await request(app)
      .post("/waitlist")
      .send({ email: "not-an-email", city: "Gent" });

    expect(res.status).toBe(422);
    expect(res.body.error).toBe("validation");
    expect(mockQuery).not.toHaveBeenCalled();
  });

  it("returns 422 when the city is missing", async () => {
    const res = await request(app)
      .post("/waitlist")
      .send({ email: "an@example.com" });

    expect(res.status).toBe(422);
  });
});

describe("GET /admin/waitlist (NOVA-63)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    stubVerify.mockResolvedValue({ uid: "admin-uid" });
  });

  it("returns entries plus per-city counts for admins", async () => {
    mockQuery
      .mockResolvedValueOnce({
        rows: [{ id: 1, email: "an@example.com", city: "Gent", locale: "nl", created_at: "2026-06-01" }],
        rowCount: 1
      }) // entries
      .mockResolvedValueOnce({
        rows: [{ city: "Gent", signups: 4 }],
        rowCount: 1
      }); // byCity

    const res = await request(app)
      .get("/admin/waitlist")
      .set("Authorization", "Bearer tok");

    expect(res.status).toBe(200);
    expect(res.body.entries).toHaveLength(1);
    expect(res.body.byCity[0]).toMatchObject({ city: "Gent", signups: 4 });
  });

  it("returns 403 for non-admin users", async () => {
    stubVerify.mockResolvedValue({ uid: "regular-user" });
    const res = await request(app)
      .get("/admin/waitlist")
      .set("Authorization", "Bearer tok");
    expect(res.status).toBe(403);
  });
});

describe("POST /bookings — WhatsApp opt-in (NOVA-301)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    stubVerify.mockResolvedValue({ uid: "user-1", email: "test@example.com" });
    mockWithTransaction.mockImplementation(async (fn: (c: unknown) => Promise<unknown>) => {
      const fakeClient = {
        query: vi.fn().mockResolvedValue({ rows: [{ booking_id: 99 }], rowCount: 1 })
      };
      return fn(fakeClient);
    });
  });

  it("upserts user_channel_prefs with whatsapp_enabled=true when opted in", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ user_id: 42, terms_accepted_at: "2026-01-01T00:00:00Z" }], rowCount: 1 }) // user+terms
      .mockResolvedValueOnce({ rows: [], rowCount: 1 }); // user_channel_prefs upsert

    const res = await request(app)
      .post("/bookings")
      .set("Authorization", "Bearer tok")
      .send({ ...BASE_BOOKING, date: nextFriday(), whatsappOptIn: true });

    expect(res.status).toBe(201);
    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining("user_channel_prefs"),
      [42, true]
    );
  });

  it("upserts user_channel_prefs with whatsapp_enabled=false by default", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ user_id: 42, terms_accepted_at: "2026-01-01T00:00:00Z" }], rowCount: 1 }) // user+terms
      .mockResolvedValueOnce({ rows: [], rowCount: 1 }); // user_channel_prefs upsert

    const res = await request(app)
      .post("/bookings")
      .set("Authorization", "Bearer tok")
      .send({ ...BASE_BOOKING, date: nextFriday() });

    expect(res.status).toBe(201);
    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining("user_channel_prefs"),
      [42, false]
    );
  });

  it("booking succeeds even when user_channel_prefs upsert throws", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ user_id: 42, terms_accepted_at: "2026-01-01T00:00:00Z" }], rowCount: 1 }) // user+terms
      .mockRejectedValueOnce(new Error("DB timeout")); // user_channel_prefs upsert fails

    const res = await request(app)
      .post("/bookings")
      .set("Authorization", "Bearer tok")
      .send({ ...BASE_BOOKING, date: nextFriday(), whatsappOptIn: true });

    expect(res.status).toBe(201);
    expect(res.body).toHaveProperty("bookingId");
    expect(stubDispatch).toHaveBeenCalledWith("match", expect.any(Number));
  });
});

describe("GET /admin/bookings/:id/candidates (NOVA-291)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    stubVerify.mockResolvedValue({ uid: "admin-uid" });
  });

  const BREAKDOWN = {
    score: 0.85,
    tasteCosine: 0.8,
    axisAlignmentVal: 0.9,
    distanceFactor: 0.95,
    categoryStrength: 0.5,
    freshnessBonus: 0,
    themeBonusVal: 0.1,
    occasionBonusVal: 0,
    ratingBonusVal: 0,
    total: 0.95,
  };

  it("returns 400 for a non-numeric booking id", async () => {
    const res = await request(app)
      .get("/admin/bookings/abc/candidates")
      .set("Authorization", "Bearer tok");

    expect(res.status).toBe(400);
    expect(res.body.error).toBe("invalid_id");
  });

  it("returns 404 when booking does not exist", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 });

    const res = await request(app)
      .get("/admin/bookings/99/candidates")
      .set("Authorization", "Bearer tok");

    expect(res.status).toBe(404);
    expect(res.body.error).toBe("not_found");
  });

  it("returns ranked candidates with score breakdown for both slot types", async () => {
    mockQuery
      .mockResolvedValueOnce({
        rows: [{ booking_id: 7, home_lat: 51.22, home_lng: 4.4 }],
        rowCount: 1,
      }) // booking lookup
      .mockResolvedValueOnce({
        rows: [
          {
            id: 1, slot_type: "activity", entity_id: 10, score: 0.95, rank: 1,
            breakdown: BREAKDOWN, excluded_reason: null,
            name: "Atelier Lumière", partner_id: 1, partner_name: "Atelier Partner",
            price_tier: 2, distance_km: 3.2,
          },
          {
            id: 2, slot_type: "restaurant", entity_id: 20, score: 0.88, rank: 1,
            breakdown: BREAKDOWN, excluded_reason: null,
            name: "Bistro Noord", partner_id: 2, partner_name: "Noord Partner",
            price_tier: 3, distance_km: 1.5,
          },
        ],
        rowCount: 2,
      }); // candidates query

    const res = await request(app)
      .get("/admin/bookings/7/candidates")
      .set("Authorization", "Bearer tok");

    expect(res.status).toBe(200);
    expect(res.body.bookingId).toBe(7);
    expect(res.body.candidates).toHaveLength(2);

    const act = res.body.candidates[0];
    expect(act.slot_type).toBe("activity");
    expect(act.rank).toBe(1);
    expect(act.name).toBe("Atelier Lumière");
    expect(act.partner_name).toBe("Atelier Partner");
    expect(act.breakdown).toHaveProperty("tasteCosine");
    expect(act.breakdown).toHaveProperty("total");
    expect(act.breakdown.tasteCosine).toBe(0.8);

    const rest = res.body.candidates[1];
    expect(rest.slot_type).toBe("restaurant");
    expect(rest.name).toBe("Bistro Noord");
    expect(rest.distance_km).toBe(1.5);
  });

  it("returns 403 for non-admin users", async () => {
    stubVerify.mockResolvedValue({ uid: "regular-user" });

    const res = await request(app)
      .get("/admin/bookings/7/candidates")
      .set("Authorization", "Bearer tok");

    expect(res.status).toBe(403);
  });
});

describe("Rate limiting & abuse protection (NOVA-14)", () => {
  // Tight per-test limits so a short scripted loop trips them deterministically.
  const TIGHT = {
    quiz: {
      perIp: { windowMs: 60_000, max: 100 },
      perUser: { windowMs: 1_000, max: 2 },
      maxBodyBytes: 64
    },
    booking: {
      perIp: { windowMs: 60_000, max: 2 },
      perUser: { windowMs: 60_000, max: 100 },
      maxBodyBytes: 1_024
    }
  };

  beforeEach(() => {
    vi.clearAllMocks();
    stubVerify.mockResolvedValue({ uid: "user-1" });
    // Limiter sits before the handler; still stub the DB for requests that pass.
    mockQuery.mockResolvedValue({ rows: [{ user_id: 42 }], rowCount: 1 });
    mockWithTransaction.mockImplementation(async (fn: (c: unknown) => Promise<unknown>) => {
      const fakeClient = { query: vi.fn().mockResolvedValue({ rows: [{ user_id: 42 }], rowCount: 1 }) };
      return fn(fakeClient);
    });
  });

  it("returns a structured 429 with Retry-After once the per-user quiz limit trips", async () => {
    const onThrottle = vi.fn();
    const rlApp = makeApp({ rateLimits: TIGHT, onThrottle });
    const body = { axes: { active_calm: 0 }, categoryVector: {}, restrictions: [], cuisineBlocklist: [] };

    const send = () =>
      request(rlApp).post("/quiz").set("Authorization", "Bearer tok").send(body);

    expect((await send()).status).not.toBe(429); // 1
    expect((await send()).status).not.toBe(429); // 2
    const third = await send(); // 3 → over the perUser max of 2

    expect(third.status).toBe(429);
    expect(third.body).toMatchObject({ error: "rate_limited", scope: "quiz", limit: "user" });
    expect(third.body.retryAfterSec).toBeGreaterThanOrEqual(1);
    expect(third.headers["retry-after"]).toBeDefined();
    expect(onThrottle).toHaveBeenCalledWith(
      expect.objectContaining({ scope: "quiz", limit: "user", uid: "user-1" })
    );
  });

  it("returns 429 once the per-IP booking limit trips", async () => {
    const rlApp = makeApp({ rateLimits: TIGHT });
    const send = () =>
      request(rlApp).post("/bookings").set("Authorization", "Bearer tok").send({ junk: true });

    expect((await send()).status).not.toBe(429); // 1
    expect((await send()).status).not.toBe(429); // 2
    const third = await send(); // 3 → over perIp max of 2

    expect(third.status).toBe(429);
    expect(third.body).toMatchObject({ error: "rate_limited", scope: "booking", limit: "ip" });
  });

  it("does not throttle legitimate paced traffic (window advances between calls)", async () => {
    let clock = 5_000_000;
    const rlApp = makeApp({ rateLimits: TIGHT, rateLimitClock: () => clock });
    const body = { axes: { active_calm: 0 }, categoryVector: {}, restrictions: [], cuisineBlocklist: [] };

    // perUser window is 1s; pace one request per window → never trips.
    for (let i = 0; i < 6; i++) {
      const res = await request(rlApp).post("/quiz").set("Authorization", "Bearer tok").send(body);
      expect(res.status).not.toBe(429);
      clock += 1_001; // advance past the window
    }
  });

  it("rejects oversized payloads with a structured 413", async () => {
    const rlApp = makeApp({ rateLimits: TIGHT });
    const huge = { axes: { active_calm: 0 }, note: "x".repeat(500) }; // > 64-byte quiz cap

    const res = await request(rlApp)
      .post("/quiz")
      .set("Authorization", "Bearer tok")
      .send(huge);

    expect(res.status).toBe(413);
    expect(res.body.error).toBe("payload_too_large");
  });
});

// ── POST /admin/broadcast — messaging governance gate ──────────────────────

describe("POST /admin/broadcast (messaging governance — NOVA-3868)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    stubVerify.mockResolvedValue({ uid: "admin-uid" });
  });

  it("returns 401 for unauthenticated requests", async () => {
    const res = await request(app).post("/admin/broadcast").send({ templateId: "promo_v1" });
    expect(res.status).toBe(401);
  });

  it("returns 403 for non-admin users", async () => {
    stubVerify.mockResolvedValue({ uid: "non-admin-uid" });
    const res = await request(app)
      .post("/admin/broadcast")
      .set("Authorization", "Bearer tok")
      .send({ templateId: "promo_v1" });
    expect(res.status).toBe(403);
  });

  it("returns 422 when templateId is missing", async () => {
    const res = await request(app)
      .post("/admin/broadcast")
      .set("Authorization", "Bearer tok")
      .send({});
    expect(res.status).toBe(422);
    expect(res.body.error).toBe("templateId required");
  });

  it("returns recipientCount for opted-in users only (marketing opt-in gate)", async () => {
    // DB returns two users: one opted in, one not. The query already filters on the DB side.
    // The route queries marketing_opt_in=true so only opted-in rows come back.
    mockQuery.mockImplementation((sql: string) => {
      if (typeof sql === "string" && sql.includes("marketing_opt_in")) {
        return Promise.resolve({ rows: [
          { user_id: 1, marketing_opt_in: true },
          { user_id: 2, marketing_opt_in: true },
        ], rowCount: 2 });
      }
      return Promise.resolve({ rows: [], rowCount: 0 });
    });

    const res = await request(app)
      .post("/admin/broadcast")
      .set("Authorization", "Bearer tok")
      .send({ templateId: "promo_v1" });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, templateId: "promo_v1", recipientCount: 2 });
  });

  it("marketing assertAudienceSendAllowed throws for non-opted-in recipient", () => {
    expect(() => assertAudienceSendAllowed("marketing", { marketingOptIn: false }))
      .toThrow(/Messaging policy violation/);
    expect(() => assertAudienceSendAllowed("transactional", { marketingOptIn: false }))
      .not.toThrow();
  });
});

// ── POST /admin/bookings/:id/send-confirmation — overbooking guard (NOVA-659) ──

describe("POST /admin/bookings/:id/send-confirmation (NOVA-659)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    stubVerify.mockResolvedValue({ uid: "admin-uid" });
  });

  it("confirms a contacting booking and dispatches orchestrate", async () => {
    mockWithTransaction.mockImplementationOnce(async (fn: (c: unknown) => Promise<unknown>) => {
      const client = {
        query: vi.fn()
          .mockResolvedValueOnce({ rows: [{ booking_id: 5 }], rowCount: 1 }) // UPDATE bookings
          .mockResolvedValueOnce({ rows: [], rowCount: 1 })                  // UPDATE booking_slots
      };
      return fn(client);
    });

    const res = await request(app)
      .post("/admin/bookings/5/send-confirmation")
      .set("Authorization", "Bearer tok");

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, bookingId: 5, status: "confirmed" });
    expect(stubDispatch).toHaveBeenCalledWith("orchestrate", 5);
  });

  it("returns 404 when booking does not exist", async () => {
    mockWithTransaction.mockImplementationOnce(async (fn: (c: unknown) => Promise<unknown>) => {
      const client = {
        query: vi.fn()
          .mockResolvedValueOnce({ rows: [], rowCount: 0 }) // UPDATE → no match
          .mockResolvedValueOnce({ rows: [], rowCount: 0 }) // SELECT → not found
      };
      return fn(client);
    });

    const res = await request(app)
      .post("/admin/bookings/5/send-confirmation")
      .set("Authorization", "Bearer tok");

    expect(res.status).toBe(404);
    expect(res.body.error).toBe("not_found");
  });

  it("returns 409 wrong_state when booking is not in contacting state", async () => {
    mockWithTransaction.mockImplementationOnce(async (fn: (c: unknown) => Promise<unknown>) => {
      const client = {
        query: vi.fn()
          .mockResolvedValueOnce({ rows: [], rowCount: 0 })                        // UPDATE → no match
          .mockResolvedValueOnce({ rows: [{ status: "confirmed" }], rowCount: 1 }) // SELECT
      };
      return fn(client);
    });

    const res = await request(app)
      .post("/admin/bookings/5/send-confirmation")
      .set("Authorization", "Bearer tok");

    expect(res.status).toBe(409);
    expect(res.body.error).toBe("wrong_state");
    expect(res.body.currentStatus).toBe("confirmed");
  });

  it("concurrent confirms: exactly one succeeds, one gets 409 (NOVA-659 overbooking guard)", async () => {
    // First transaction wins: booking transitions contacting → confirmed.
    mockWithTransaction.mockImplementationOnce(async (fn: (c: unknown) => Promise<unknown>) => {
      const client = {
        query: vi.fn()
          .mockResolvedValueOnce({ rows: [{ booking_id: 5 }], rowCount: 1 }) // UPDATE → success
          .mockResolvedValueOnce({ rows: [], rowCount: 1 })                  // UPDATE slots
      };
      return fn(client);
    });
    // Second transaction loses: booking already confirmed → rowCount=0 → 409.
    mockWithTransaction.mockImplementationOnce(async (fn: (c: unknown) => Promise<unknown>) => {
      const client = {
        query: vi.fn()
          .mockResolvedValueOnce({ rows: [], rowCount: 0 })                        // UPDATE → no match
          .mockResolvedValueOnce({ rows: [{ status: "confirmed" }], rowCount: 1 }) // SELECT
      };
      return fn(client);
    });

    const [r1, r2] = await Promise.all([
      request(app).post("/admin/bookings/5/send-confirmation").set("Authorization", "Bearer tok"),
      request(app).post("/admin/bookings/5/send-confirmation").set("Authorization", "Bearer tok"),
    ]);

    // Exactly one succeeds and exactly one is rejected.
    const statuses = [r1.status, r2.status].sort();
    expect(statuses).toEqual([200, 409]);
    // Orchestrate is dispatched only for the winning confirm.
    expect(stubDispatch).toHaveBeenCalledTimes(1);
    expect(stubDispatch).toHaveBeenCalledWith("orchestrate", 5);
  });

  it("returns 403 for non-admin users", async () => {
    stubVerify.mockResolvedValue({ uid: "regular-user" });

    const res = await request(app)
      .post("/admin/bookings/5/send-confirmation")
      .set("Authorization", "Bearer tok");

    expect(res.status).toBe(403);
  });
});

// ── POST /bookings/:id/cancel + /reschedule — NOVA-656 self-service ──────────

describe("POST /bookings/:id/cancel (NOVA-656)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    stubVerify.mockResolvedValue({ uid: "user-1" });
  });

  it("returns 400 for a non-numeric booking id", async () => {
    const res = await request(app)
      .post("/bookings/abc/cancel")
      .set("Authorization", "Bearer tok");
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("invalid_id");
  });

  it("returns 404 when user row does not exist", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 }); // getUserId
    const res = await request(app)
      .post("/bookings/10/cancel")
      .set("Authorization", "Bearer tok");
    expect(res.status).toBe(404);
    expect(res.body.error).toBe("user_not_found");
  });

  it("returns 404 when booking is not owned by caller", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ user_id: 42 }], rowCount: 1 }) // getUserId
      .mockResolvedValueOnce({ rows: [], rowCount: 0 }); // booking lookup
    const res = await request(app)
      .post("/bookings/10/cancel")
      .set("Authorization", "Bearer tok");
    expect(res.status).toBe(404);
    expect(res.body.error).toBe("not_found");
  });

  it("returns 409 wrong_state when booking is not confirmed", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ user_id: 42 }], rowCount: 1 }) // getUserId
      .mockResolvedValueOnce({
        rows: [{ status: "matching", date: "2099-12-31", start_time_pref: "20:00" }],
        rowCount: 1
      }); // booking
    const res = await request(app)
      .post("/bookings/10/cancel")
      .set("Authorization", "Bearer tok");
    expect(res.status).toBe(409);
    expect(res.body.error).toBe("wrong_state");
    expect(res.body.currentStatus).toBe("matching");
  });

  it("returns 409 wrong_state when booking is already cancelled", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ user_id: 42 }], rowCount: 1 })
      .mockResolvedValueOnce({
        rows: [{ status: "cancelled", date: "2099-12-31", start_time_pref: "20:00" }],
        rowCount: 1
      });
    const res = await request(app)
      .post("/bookings/10/cancel")
      .set("Authorization", "Bearer tok");
    expect(res.status).toBe(409);
    expect(res.body.error).toBe("wrong_state");
  });

  it("returns 409 cancellation_deadline_passed when within 48 h of experience", async () => {
    // Use a date in the past to guarantee deadline has passed.
    mockQuery
      .mockResolvedValueOnce({ rows: [{ user_id: 42 }], rowCount: 1 })
      .mockResolvedValueOnce({
        rows: [{ status: "confirmed", date: "2020-01-01", start_time_pref: "20:00" }],
        rowCount: 1
      });
    const res = await request(app)
      .post("/bookings/10/cancel")
      .set("Authorization", "Bearer tok");
    expect(res.status).toBe(409);
    expect(res.body.error).toBe("cancellation_deadline_passed");
  });

  it("cancels a confirmed booking >48 h before the experience", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ user_id: 42 }], rowCount: 1 }) // getUserId
      .mockResolvedValueOnce({
        rows: [{ status: "confirmed", date: "2099-12-31", start_time_pref: "20:00" }],
        rowCount: 1
      }) // booking
      .mockResolvedValueOnce({ rows: [], rowCount: 1 }); // UPDATE

    const res = await request(app)
      .post("/bookings/10/cancel")
      .set("Authorization", "Bearer tok");

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, bookingId: 10, status: "cancelled" });
  });

  it("returns 401 without auth token", async () => {
    const res = await request(app).post("/bookings/10/cancel");
    expect(res.status).toBe(401);
  });
});

describe("POST /bookings/:id/reschedule (NOVA-656)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    stubVerify.mockResolvedValue({ uid: "user-1" });
  });

  it("returns 409 wrong_state when booking is not confirmed", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ user_id: 42 }], rowCount: 1 })
      .mockResolvedValueOnce({
        rows: [{ status: "queued", date: "2099-12-31", start_time_pref: "20:00" }],
        rowCount: 1
      });
    const res = await request(app)
      .post("/bookings/10/reschedule")
      .set("Authorization", "Bearer tok");
    expect(res.status).toBe(409);
    expect(res.body.error).toBe("wrong_state");
  });

  it("returns 409 cancellation_deadline_passed when within 48 h", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ user_id: 42 }], rowCount: 1 })
      .mockResolvedValueOnce({
        rows: [{ status: "confirmed", date: "2020-06-01", start_time_pref: "19:00" }],
        rowCount: 1
      });
    const res = await request(app)
      .post("/bookings/10/reschedule")
      .set("Authorization", "Bearer tok");
    expect(res.status).toBe(409);
    expect(res.body.error).toBe("cancellation_deadline_passed");
  });

  it("cancels a confirmed booking and returns rebookUrl", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ user_id: 42 }], rowCount: 1 }) // getUserId
      .mockResolvedValueOnce({
        rows: [{ status: "confirmed", date: "2099-12-31", start_time_pref: "19:00" }],
        rowCount: 1
      }) // booking
      .mockResolvedValueOnce({ rows: [], rowCount: 1 }); // UPDATE

    const res = await request(app)
      .post("/bookings/10/reschedule")
      .set("Authorization", "Bearer tok");

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      ok: true,
      bookingId: 10,
      status: "cancelled",
      rebookUrl: "/book",
    });
  });

  it("returns 401 without auth token", async () => {
    const res = await request(app).post("/bookings/10/reschedule");
    expect(res.status).toBe(401);
  });
});

// ── POST /me/consent — consent capture (NOVA-3867) ────────────────────────────

describe("POST /me/consent (NOVA-3867)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    stubVerify.mockResolvedValue({ uid: "user-1" });
  });

  it("returns 201 with termsAccepted:true on valid submission", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ user_id: 42 }], rowCount: 1 });
    mockWithTransaction.mockImplementation(async (fn: (c: unknown) => Promise<unknown>) => {
      const client = { query: vi.fn().mockResolvedValue({ rows: [], rowCount: 1 }) };
      return fn(client);
    });

    const res = await request(app)
      .post("/me/consent")
      .set("Authorization", "Bearer tok")
      .send({ termsAccepted: true, marketingOptIn: false });

    expect(res.status).toBe(201);
    expect(res.body.ok).toBe(true);
    expect(res.body.termsAccepted).toBe(true);
    expect(res.body.marketingOptIn).toBe(false);
    expect(res.body.termsAcceptedAt).toBeDefined();
  });

  it("persists marketingOptIn:true in the consent response", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ user_id: 42 }], rowCount: 1 });
    mockWithTransaction.mockImplementation(async (fn: (c: unknown) => Promise<unknown>) => {
      const client = { query: vi.fn().mockResolvedValue({ rows: [], rowCount: 1 }) };
      return fn(client);
    });

    const res = await request(app)
      .post("/me/consent")
      .set("Authorization", "Bearer tok")
      .send({ termsAccepted: true, marketingOptIn: true, termsVersion: "v1.0" });

    expect(res.status).toBe(201);
    expect(res.body.marketingOptIn).toBe(true);
  });

  it("returns 422 {error:'terms_required'} when termsAccepted is false", async () => {
    const res = await request(app)
      .post("/me/consent")
      .set("Authorization", "Bearer tok")
      .send({ termsAccepted: false, marketingOptIn: false });

    expect(res.status).toBe(422);
    expect(res.body.error).toBe("terms_required");
  });

  it("returns 422 {error:'terms_required'} when termsAccepted is missing", async () => {
    const res = await request(app)
      .post("/me/consent")
      .set("Authorization", "Bearer tok")
      .send({ marketingOptIn: false });

    expect(res.status).toBe(422);
    expect(res.body.error).toBe("terms_required");
  });

  it("returns 422 when marketingOptIn is not a boolean", async () => {
    const res = await request(app)
      .post("/me/consent")
      .set("Authorization", "Bearer tok")
      .send({ termsAccepted: true, marketingOptIn: "yes" });

    expect(res.status).toBe(422);
    expect(res.body.error).toBe("marketingOptIn must be boolean");
  });

  it("returns 404 when the user row does not exist", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 });

    const res = await request(app)
      .post("/me/consent")
      .set("Authorization", "Bearer tok")
      .send({ termsAccepted: true, marketingOptIn: true });

    expect(res.status).toBe(404);
    expect(res.body.error).toBe("user_not_found");
  });

  it("returns 401 for unauthenticated requests", async () => {
    const res = await request(app)
      .post("/me/consent")
      .send({ termsAccepted: true, marketingOptIn: false });

    expect(res.status).toBe(401);
  });
});

// ── POST /admin/bookings/:id/request-availability — NOVA-294 ─────────────────

describe("POST /admin/bookings/:id/request-availability (NOVA-294)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    stubVerify.mockResolvedValue({ uid: "admin-uid" });
  });

  it("returns 400 for a non-numeric booking id", async () => {
    const res = await request(app)
      .post("/admin/bookings/abc/request-availability")
      .set("Authorization", "Bearer tok");
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("invalid_id");
  });

  it("returns 404 when booking does not exist", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 });
    const res = await request(app)
      .post("/admin/bookings/7/request-availability")
      .set("Authorization", "Bearer tok");
    expect(res.status).toBe(404);
    expect(res.body.error).toBe("not_found");
  });

  it("returns 409 when booking is not in approved state", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ status: "contacting" }], rowCount: 1 });
    const res = await request(app)
      .post("/admin/bookings/7/request-availability")
      .set("Authorization", "Bearer tok");
    expect(res.status).toBe(409);
    expect(res.body.error).toBe("wrong_state");
  });

  it("transitions approved → contacting, dispatches orchestrate, returns 200", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ status: "approved" }], rowCount: 1 }) // SELECT status
      .mockResolvedValueOnce({ rows: [], rowCount: 1 }); // UPDATE

    const res = await request(app)
      .post("/admin/bookings/7/request-availability")
      .set("Authorization", "Bearer tok");

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, bookingId: 7, status: "contacting" });
    expect(stubDispatch).toHaveBeenCalledWith("orchestrate", 7);
  });

  it("returns 403 for non-admin users", async () => {
    stubVerify.mockResolvedValue({ uid: "regular-user" });
    const res = await request(app)
      .post("/admin/bookings/7/request-availability")
      .set("Authorization", "Bearer tok");
    expect(res.status).toBe(403);
  });
});

// ── POST /bookings — terms-not-accepted gate (NOVA-3867) ──────────────────────

describe("POST /bookings — terms gate (NOVA-3867)", () => {
  // Fresh app so the rate limiter state from earlier booking tests never interferes.
  const termsApp = makeApp();

  beforeEach(() => {
    vi.clearAllMocks();
    stubVerify.mockResolvedValue({ uid: "terms-gate-user", email: "terms@example.com" });
  });

  it("returns 403 {error:'terms_not_accepted'} when user has not accepted T&C", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ user_id: 42, terms_accepted_at: null }], rowCount: 1 });

    const res = await request(termsApp)
      .post("/bookings")
      .set("Authorization", "Bearer tok")
      .send({ ...BASE_BOOKING, date: nextFriday() });

    expect(res.status).toBe(403);
    expect(res.body.error).toBe("terms_not_accepted");
    expect(stubDispatch).not.toHaveBeenCalled();
  });
});

// ── POST /admin/bookings/:id/slots/:slotId/attach (NOVA-292) ─────────────────

describe("POST /admin/bookings/:id/slots/:slotId/attach (NOVA-292)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    stubVerify.mockResolvedValue({ uid: "admin-uid" });
  });

  it("returns 400 for non-numeric booking or slot id", async () => {
    const res = await request(app)
      .post("/admin/bookings/abc/slots/1/attach")
      .set("Authorization", "Bearer tok")
      .send({ entityId: 10 });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("invalid_id");
  });

  it("returns 422 when entityId is missing", async () => {
    const res = await request(app)
      .post("/admin/bookings/7/slots/1/attach")
      .set("Authorization", "Bearer tok")
      .send({});
    expect(res.status).toBe(422);
    expect(res.body.error).toMatch(/entityId/);
  });

  it("returns 404 when booking does not exist", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 });
    const res = await request(app)
      .post("/admin/bookings/99/slots/1/attach")
      .set("Authorization", "Bearer tok")
      .send({ entityId: 10 });
    expect(res.status).toBe(404);
    expect(res.body.error).toBe("not_found");
  });

  it("returns 409 when booking is in a disallowed state (confirmed)", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ status: "confirmed" }], rowCount: 1 });
    const res = await request(app)
      .post("/admin/bookings/7/slots/1/attach")
      .set("Authorization", "Bearer tok")
      .send({ entityId: 10 });
    expect(res.status).toBe(409);
    expect(res.body.error).toBe("wrong_state");
    expect(res.body.currentStatus).toBe("confirmed");
  });

  it("returns 409 when booking is cancelled", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ status: "cancelled" }], rowCount: 1 });
    const res = await request(app)
      .post("/admin/bookings/7/slots/1/attach")
      .set("Authorization", "Bearer tok")
      .send({ entityId: 10 });
    expect(res.status).toBe(409);
    expect(res.body.error).toBe("wrong_state");
  });

  it("returns 404 when slot does not belong to booking", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ status: "awaiting_approval" }], rowCount: 1 }) // booking
      .mockResolvedValueOnce({ rows: [], rowCount: 0 }); // slot
    const res = await request(app)
      .post("/admin/bookings/7/slots/999/attach")
      .set("Authorization", "Bearer tok")
      .send({ entityId: 10 });
    expect(res.status).toBe(404);
    expect(res.body.error).toBe("slot_not_found");
  });

  it("attaches entity in awaiting_approval state and returns ok", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ status: "awaiting_approval" }], rowCount: 1 }) // booking
      .mockResolvedValueOnce({ rows: [{ slot_id: 1 }], rowCount: 1 })                  // slot
      .mockResolvedValueOnce({ rows: [], rowCount: 1 })                                 // UPDATE
      .mockResolvedValueOnce({ rows: [], rowCount: 1 });                                // INSERT audit
    const res = await request(app)
      .post("/admin/bookings/7/slots/1/attach")
      .set("Authorization", "Bearer tok")
      .send({ entityId: 10 });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, bookingId: 7, slotId: 1, entityId: 10 });
  });

  it("attaches entity in approved state and returns ok", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ status: "approved" }], rowCount: 1 }) // booking
      .mockResolvedValueOnce({ rows: [{ slot_id: 1 }], rowCount: 1 })         // slot
      .mockResolvedValueOnce({ rows: [], rowCount: 1 })                        // UPDATE
      .mockResolvedValueOnce({ rows: [], rowCount: 1 });                       // INSERT audit
    const res = await request(app)
      .post("/admin/bookings/7/slots/1/attach")
      .set("Authorization", "Bearer tok")
      .send({ entityId: 42 });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, bookingId: 7, slotId: 1, entityId: 42 });
  });

  it("accepts a numeric-string entityId (pg returns BIGINT ids as strings)", async () => {
    // Regression: the Ops console round-trips candidate entity_ids straight
    // from the API; before coercion a string entityId got a silent 422 and
    // the Attach button "did nothing".
    mockQuery
      .mockResolvedValueOnce({ rows: [{ status: "awaiting_approval" }], rowCount: 1 }) // booking
      .mockResolvedValueOnce({ rows: [{ slot_id: 1 }], rowCount: 1 })                  // slot
      .mockResolvedValueOnce({ rows: [], rowCount: 1 })                                 // UPDATE
      .mockResolvedValueOnce({ rows: [], rowCount: 1 });                                // INSERT audit
    const res = await request(app)
      .post("/admin/bookings/7/slots/1/attach")
      .set("Authorization", "Bearer tok")
      .send({ entityId: "10" });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, bookingId: 7, slotId: 1, entityId: 10 });
  });

  it("rejects a non-numeric entityId", async () => {
    const res = await request(app)
      .post("/admin/bookings/7/slots/1/attach")
      .set("Authorization", "Bearer tok")
      .send({ entityId: "not-a-number" });
    expect(res.status).toBe(422);
    expect(res.body.error).toMatch(/entityId/);
  });

  it("returns 403 for non-admin users", async () => {
    stubVerify.mockResolvedValue({ uid: "regular-user" });
    const res = await request(app)
      .post("/admin/bookings/7/slots/1/attach")
      .set("Authorization", "Bearer tok")
      .send({ entityId: 10 });
    expect(res.status).toBe(403);
  });
});

// ── GET /admin/users (NOVA-287) ───────────────────────────────────────────────

describe("GET /admin/users (NOVA-287)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    stubVerify.mockResolvedValue({ uid: "admin-uid" });
  });

  it("returns paginated user list for admins", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ total: "2" }], rowCount: 1 })
      .mockResolvedValueOnce({
        rows: [
          { user_id: 1, first_name: "An", last_name: "B", email: "an@example.com", language: "nl", created_at: "2026-01-01", booking_count: "3", taste_done: true },
          { user_id: 2, first_name: "Bo", last_name: "C", email: "bo@example.com", language: "en", created_at: "2026-01-02", booking_count: "0", taste_done: false },
        ],
        rowCount: 2,
      });

    const res = await request(app)
      .get("/admin/users")
      .set("Authorization", "Bearer tok");

    expect(res.status).toBe(200);
    expect(res.body.users).toHaveLength(2);
    expect(res.body.total).toBe(2);
    expect(res.body.page).toBe(1);
    expect(res.body.users[0]).toMatchObject({ user_id: 1, booking_count: 3 });
  });

  it("passes search query to SQL and returns matching users", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ total: "1" }], rowCount: 1 })
      .mockResolvedValueOnce({
        rows: [{ user_id: 3, first_name: "Ce", last_name: "D", email: "ce@example.com", language: "nl", created_at: "2026-01-03", booking_count: "1", taste_done: false }],
        rowCount: 1,
      });

    const res = await request(app)
      .get("/admin/users?q=ce")
      .set("Authorization", "Bearer tok");

    expect(res.status).toBe(200);
    expect(res.body.users).toHaveLength(1);
    // Verify the search param was forwarded (first call = COUNT, second = list)
    expect(mockQuery).toHaveBeenCalledTimes(2);
    // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access
    const countCall = (mockQuery as ReturnType<typeof vi.fn>).mock.calls[0]!;
    expect(countCall[1][0]).toBe("ce");
  });

  it("returns 403 for non-admin users", async () => {
    stubVerify.mockResolvedValue({ uid: "regular-user" });
    const res = await request(app)
      .get("/admin/users")
      .set("Authorization", "Bearer tok");
    expect(res.status).toBe(403);
  });
});

// ── GET /admin/users/:id (NOVA-287) ───────────────────────────────────────────

describe("GET /admin/users/:id (NOVA-287)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    stubVerify.mockResolvedValue({ uid: "admin-uid" });
  });

  it("returns 400 for non-numeric id", async () => {
    const res = await request(app)
      .get("/admin/users/abc")
      .set("Authorization", "Bearer tok");
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("invalid_id");
  });

  it("returns 404 when user not found", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 });
    const res = await request(app)
      .get("/admin/users/999")
      .set("Authorization", "Bearer tok");
    expect(res.status).toBe(404);
    expect(res.body.error).toBe("not_found");
  });

  it("returns 360 view with taste, restrictions, history, bookings, billing", async () => {
    mockQuery
      .mockResolvedValueOnce({
        rows: [{ user_id: 42, first_name: "An", last_name: "B", email: "an@example.com", language: "nl", created_at: "2026-01-01", anonymized_at: null }],
        rowCount: 1,
      }) // user
      .mockResolvedValueOnce({
        rows: [{
          axis_active_calm: 0.5,
          axis_handson_spectator: 0.3,
          axis_novelty_comfort: 0.7,
          axis_heady_sensory: 0.2,
          axis_lively_intimate: 0.4,
          category_vector: { art: 0.8 },
          preferred_occasion: "anniversary",
          preferred_theme_tags: ["artsy"],
          updated_at: "2026-02-01",
        }],
        rowCount: 1,
      }) // taste
      .mockResolvedValueOnce({ rows: [{ restriction: "gluten-free" }], rowCount: 1 }) // restrictions
      .mockResolvedValueOnce({ rows: [{ food_type: "sushi" }], rowCount: 1 }) // cuisine
      .mockResolvedValueOnce({
        rows: [{ id: 1, entity_type: "activity", entity_id: 7, category: "art", done_at: "2026-03-01" }],
        rowCount: 1,
      }) // experience_history
      .mockResolvedValueOnce({
        rows: [{ booking_id: 10, type: "single", status: "completed", date: "2026-04-01", group_size: 2, budget_tier: 3, created_at: "2026-03-15" }],
        rowCount: 1,
      }) // bookings
      .mockResolvedValueOnce({
        rows: [{ id: 5, booking_id: 10, type: "charge", amount_eur: "3.99", provider_ref: "pi_123", created_at: "2026-03-15" }],
        rowCount: 1,
      }); // billing

    const res = await request(app)
      .get("/admin/users/42")
      .set("Authorization", "Bearer tok");

    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ user_id: 42, first_name: "An" });
    expect(res.body.user.taste).toMatchObject({ axis_active_calm: 0.5, category_vector: { art: 0.8 } });
    expect(res.body.user.restrictions).toEqual(["gluten-free"]);
    expect(res.body.user.cuisine_blocklist).toEqual(["sushi"]);
    expect(res.body.user.experience_history).toHaveLength(1);
    expect(res.body.user.experience_history[0]).toMatchObject({ entity_type: "activity", entity_id: 7 });
    expect(res.body.user.bookings).toHaveLength(1);
    expect(res.body.user.billing).toHaveLength(1);
  });

  it("returns null taste when user has no taste profile", async () => {
    mockQuery
      .mockResolvedValueOnce({
        rows: [{ user_id: 43, first_name: "No", last_name: "Taste", email: null, language: "nl", created_at: "2026-01-01", anonymized_at: null }],
        rowCount: 1,
      })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 }) // taste
      .mockResolvedValueOnce({ rows: [], rowCount: 0 }) // restrictions
      .mockResolvedValueOnce({ rows: [], rowCount: 0 }) // cuisine
      .mockResolvedValueOnce({ rows: [], rowCount: 0 }) // history
      .mockResolvedValueOnce({ rows: [], rowCount: 0 }) // bookings
      .mockResolvedValueOnce({ rows: [], rowCount: 0 }); // billing

    const res = await request(app)
      .get("/admin/users/43")
      .set("Authorization", "Bearer tok");

    expect(res.status).toBe(200);
    expect(res.body.user.taste).toBeNull();
    expect(res.body.user.restrictions).toEqual([]);
    expect(res.body.user.experience_history).toEqual([]);
  });

  it("returns 403 for non-admin users", async () => {
    stubVerify.mockResolvedValue({ uid: "regular-user" });
    const res = await request(app)
      .get("/admin/users/42")
      .set("Authorization", "Bearer tok");
    expect(res.status).toBe(403);
  });
});

// ── GET /internal/errors — error buffer ring (NOVA-3860) ──────────────────────

describe("GET /internal/errors (NOVA-3860)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    _clearErrorBuffer();
  });

  it("returns 200 with an empty array when no errors are recorded", async () => {
    const res = await request(app).get("/internal/errors");
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it("returns recorded errors with expected shape", async () => {
    recordApiError("DB connection timeout", "GET /me");
    const res = await request(app).get("/internal/errors");
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0]).toMatchObject({
      sig: expect.any(String),
      count: 1,
      lastMsg: "DB connection timeout",
      route: "GET /me",
      ts: expect.any(String),
    });
  });

  it("deduplicates: same sig increments count instead of adding a new entry", async () => {
    recordApiError("DB connection timeout", "GET /me");
    recordApiError("DB connection timeout", "GET /me");
    const res = await request(app).get("/internal/errors");
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].count).toBe(2);
  });

  it("accumulates distinct errors as separate entries", async () => {
    recordApiError("error A", "GET /me");
    recordApiError("error B", "POST /bookings");
    const res = await request(app).get("/internal/errors");
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(2);
  });
});
