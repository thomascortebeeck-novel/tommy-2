/**
 * API CONTRACT tests (NOVA-15) — schema-drift guard.
 *
 * Unlike api.test.ts (which asserts individual fields), every request and every
 * response here is validated *as a whole* against the shared Zod schemas
 * (@novel/shared). If a route's payload contract drifts from the schema — a
 * renamed field, a dropped key, a loosened enum — these tests fail.
 *
 * Coverage (per NOVA-15):
 *  - request bodies validate against the shared schemas (BookingCreate,
 *    QuizSubmission, AdminBookingReject, ExperienceReviewSubmission, BrowseQuery);
 *  - responses validate against contract schemas declared here;
 *  - malformed payloads are rejected at the HTTP boundary with a 422 validation
 *    envelope whose `issues` match Zod's issue shape;
 *  - user-scoped queries reject *other users'* booking ids (cross-user access);
 *  - the locked 10-state machine rejects illegal jumps, both directly and through
 *    the admin approve/reject + review routes.
 *
 * Same DB-mock strategy as api.test.ts: @novel/db is fully mocked; verifyToken
 * and dispatch are injected stubs. No live Postgres, no network.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";
import { z } from "zod";
import {
  BookingCreate,
  QuizSubmission,
  AdminBookingReject,
  ExperienceReviewSubmission,
  BrowseQuery,
  BOOKING_STATUSES,
  TERMINAL_STATUSES,
  canTransition,
  assertTransition,
  isBookingStatus,
  type BookingStatus
} from "@novel/shared";
import { createApp, type AppDeps } from "../app.js";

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

import { query, withTransaction } from "@novel/db";
const mockQuery = query as ReturnType<typeof vi.fn>;
const mockWithTransaction = withTransaction as ReturnType<typeof vi.fn>;

// ─── Response contract schemas (the other half of the boundary) ─────────────
const BookingStatusEnum = z.enum(BOOKING_STATUSES);

const BookingCreatedResponse = z.object({ bookingId: z.number().int().positive() }).strict();

const BookingDetailResponse = z.object({
  booking_id: z.number().int(),
  status: BookingStatusEnum,
  type: z.string(),
  group_size: z.number().int(),
  date: z.string(),
  slots: z.array(z.record(z.string(), z.unknown())),
  candidateCount: z.number().int().nonnegative()
});

const AdminApproveResponse = z
  .object({ ok: z.literal(true), bookingId: z.number().int(), status: z.literal("approved") })
  .strict();

const AdminRejectResponse = z
  .object({
    ok: z.literal(true),
    bookingId: z.number().int(),
    status: BookingStatusEnum,
    action: z.enum(["cancel", "rematch"])
  })
  .strict();

const ReviewCreatedResponse = z
  .object({ reviewId: z.number().int(), bookingId: z.number().int() })
  .strict();

const TaxonomyResponse = z.object({
  occasions: z.array(
    z.object({ occasion_id: z.number().int(), name: z.string(), slug: z.string().nullable() })
  ),
  themes: z.array(z.string()),
  // 2026-07-08 custom-vs-theme booking vocabularies.
  activityCategories: z.array(z.string()),
  foodTypes: z.array(z.string()),
  // 2026-07-22 booking-picker card art (key → image URL).
  categoryImages: z.record(z.string()).optional(),
  foodTypeImages: z.record(z.string()).optional(),
  themedExperiences: z.array(
    z.object({
      theme_id: z.number().int(),
      name: z.string(),
      slug: z.string(),
      theme_tags: z.array(z.string()),
      image_url: z.string().nullable().optional()
    })
  )
});

/** Shared 422 envelope (app.ts + every route emit this on a Zod parse miss). */
const ValidationErrorResponse = z.object({
  error: z.literal("validation"),
  issues: z
    .array(z.object({ code: z.string(), path: z.array(z.union([z.string(), z.number()])), message: z.string() }))
    .min(1)
});

const WrongStateResponse = z.object({ error: z.literal("wrong_state"), currentStatus: z.string() });

/** Assert a payload satisfies a contract schema; surfaces the Zod issues on fail. */
function expectMatches(schema: z.ZodTypeAny, value: unknown): void {
  const r = schema.safeParse(value);
  if (!r.success) {
    throw new Error(`response violated contract:\n${JSON.stringify(r.error.issues, null, 2)}`);
  }
  expect(r.success).toBe(true);
}

// ─── Date helpers (mirror api.test.ts) ──────────────────────────────────────
function nextFriday(): string {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() + 6);
  while (d.getUTCDay() !== 5) d.setUTCDate(d.getUTCDate() + 1);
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

// ─── App factory ────────────────────────────────────────────────────────────
const stubVerify = vi.fn().mockResolvedValue({ uid: "user-1", email: "test@example.com" });
const stubDispatch = vi.fn();

function makeApp(overrides?: Partial<AppDeps>) {
  return createApp({ verifyToken: stubVerify, dispatch: stubDispatch, adminUids: ["admin-uid"], ...overrides });
}
const app = makeApp();

/**
 * Full reset between tests. `vi.clearAllMocks()` only clears call history — it
 * does NOT drain the `mockResolvedValueOnce` queue, so leftover queued DB rows
 * leak into the next test. `mockReset()` drains the queue *and* the default, so
 * each test starts from a clean slate.
 */
function resetMocks() {
  mockQuery.mockReset();
  mockWithTransaction.mockReset();
  stubDispatch.mockReset();
  stubVerify.mockReset();
}

// ════════════════════════════════════════════════════════════════════════════
// 1. REQUEST schemas — the shared contract accepts/rejects exactly as specified.
//    Exercised directly so drift in the schema (not just the route) is caught.
// ════════════════════════════════════════════════════════════════════════════
describe("request contract: shared schemas (drift guard)", () => {
  it("BookingCreate accepts a well-formed single booking", () => {
    expect(BookingCreate.safeParse({ ...BASE_BOOKING, date: "2099-01-02" }).success).toBe(true);
  });

  it("BookingCreate enforces groupSize bounds [2,6]", () => {
    expect(BookingCreate.safeParse({ ...BASE_BOOKING, date: "2099-01-02", groupSize: 1 }).success).toBe(false);
    expect(BookingCreate.safeParse({ ...BASE_BOOKING, date: "2099-01-02", groupSize: 7 }).success).toBe(false);
  });

  it("BookingCreate enforces the ISO date shape", () => {
    expect(BookingCreate.safeParse({ ...BASE_BOOKING, date: "02-01-2099" }).success).toBe(false);
  });

  it("BookingCreate superRefine: single needs exactly 1 slot", () => {
    const r = BookingCreate.safeParse({
      ...BASE_BOOKING,
      date: "2099-01-02",
      type: "single",
      slots: [
        { slotType: "activity" },
        { slotType: "restaurant" }
      ]
    });
    expect(r.success).toBe(false);
  });

  it("BookingCreate superRefine: multi needs exactly 2 slots", () => {
    const r = BookingCreate.safeParse({
      ...BASE_BOOKING,
      date: "2099-01-02",
      type: "multi",
      slots: [{ slotType: "activity" }]
    });
    expect(r.success).toBe(false);
  });

  it("BookingCreate superRefine: themed needs a themeId", () => {
    const r = BookingCreate.safeParse({
      ...BASE_BOOKING,
      date: "2099-01-02",
      type: "themed",
      slots: [{ slotType: "activity" }]
    });
    expect(r.success).toBe(false);
  });

  it("BookingCreate rejects unknown enum members (travelMode / startTimePref)", () => {
    expect(BookingCreate.safeParse({ ...BASE_BOOKING, date: "2099-01-02", travelMode: "teleport" }).success).toBe(false);
    expect(BookingCreate.safeParse({ ...BASE_BOOKING, date: "2099-01-02", startTimePref: "23:00" }).success).toBe(false);
  });

  it("QuizSubmission clamps axes to [-1,1] and weights to [0,1]", () => {
    const good = {
      axes: { active_calm: 1, handson_spectator: -1, novelty_comfort: 0, heady_sensory: 0.5, lively_intimate: -0.5 },
      categoryVector: { food: 1, outdoor: 0 }
    };
    expect(QuizSubmission.safeParse(good).success).toBe(true);
    expect(QuizSubmission.safeParse({ ...good, axes: { ...good.axes, active_calm: 1.5 } }).success).toBe(false);
    expect(QuizSubmission.safeParse({ ...good, categoryVector: { food: 2 } }).success).toBe(false);
  });

  it("ExperienceReviewSubmission enforces a 1..5 integer rating", () => {
    expect(ExperienceReviewSubmission.safeParse({ rating: 5 }).success).toBe(true);
    expect(ExperienceReviewSubmission.safeParse({ rating: 0 }).success).toBe(false);
    expect(ExperienceReviewSubmission.safeParse({ rating: 6 }).success).toBe(false);
    expect(ExperienceReviewSubmission.safeParse({ rating: 3.5 }).success).toBe(false);
  });

  it("AdminBookingReject defaults action to 'cancel' and rejects unknown actions", () => {
    expect(AdminBookingReject.parse({}).action).toBe("cancel");
    expect(AdminBookingReject.safeParse({ action: "delete" }).success).toBe(false);
  });

  it("BrowseQuery coerces query strings and enforces ranges", () => {
    expect(BrowseQuery.parse({ budgetTier: "4" }).budgetTier).toBe(4);
    expect(BrowseQuery.safeParse({ budgetTier: "9" }).success).toBe(false);
    expect(BrowseQuery.safeParse({ type: "nonsense" }).success).toBe(false);
  });
});

// ════════════════════════════════════════════════════════════════════════════
// 2. RESPONSE schemas — successful responses conform to the contract shape.
// ════════════════════════════════════════════════════════════════════════════
describe("response contract: POST /bookings", () => {
  beforeEach(() => {
    resetMocks();
    stubVerify.mockResolvedValue({ uid: "user-1" });
    mockQuery.mockResolvedValue({ rows: [{ user_id: 42, terms_accepted_at: "2026-01-01T00:00:00Z" }], rowCount: 1 });
    mockWithTransaction.mockImplementation(async (fn: (c: unknown) => Promise<unknown>) =>
      fn({ query: vi.fn().mockResolvedValue({ rows: [{ booking_id: 99 }], rowCount: 1 }) })
    );
  });

  it("201 body matches BookingCreatedResponse", async () => {
    const res = await request(app)
      .post("/bookings")
      .set("Authorization", "Bearer tok")
      .send({ ...BASE_BOOKING, date: nextFriday() });
    expect(res.status).toBe(201);
    expectMatches(BookingCreatedResponse, res.body);
  });

  it("422 envelope matches ValidationErrorResponse on a malformed payload", async () => {
    const res = await request(app)
      .post("/bookings")
      .set("Authorization", "Bearer tok")
      .send({ ...BASE_BOOKING, date: nextFriday(), groupSize: 99 });
    expect(res.status).toBe(422);
    expectMatches(ValidationErrorResponse, res.body);
  });
});

describe("response contract: GET /bookings/:id", () => {
  beforeEach(() => {
    resetMocks();
    stubVerify.mockResolvedValue({ uid: "user-1" });
  });

  it("200 body matches BookingDetailResponse with a valid BookingStatus", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ user_id: 42 }], rowCount: 1 })
      .mockResolvedValueOnce({
        rows: [{ booking_id: 10, status: "queued", type: "single", group_size: 2, date: "2099-01-07" }],
        rowCount: 1
      })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 })
      .mockResolvedValueOnce({ rows: [{ count: "3" }], rowCount: 1 });

    const res = await request(app).get("/bookings/10").set("Authorization", "Bearer tok");
    expect(res.status).toBe(200);
    expectMatches(BookingDetailResponse, res.body);
  });

  it("400 invalid_id on a non-numeric id", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ user_id: 42 }], rowCount: 1 });
    const res = await request(app).get("/bookings/not-a-number").set("Authorization", "Bearer tok");
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("invalid_id");
  });
});

describe("response contract: admin approve / reject / taxonomy", () => {
  beforeEach(() => {
    resetMocks();
    stubVerify.mockResolvedValue({ uid: "admin-uid" });
  });

  it("approve 200 body matches AdminApproveResponse", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ booking_id: 5, status: "awaiting_approval" }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [], rowCount: 1 });
    const res = await request(app).post("/admin/bookings/5/approve").set("Authorization", "Bearer tok");
    expect(res.status).toBe(200);
    expectMatches(AdminApproveResponse, res.body);
  });

  it("reject(cancel) 200 body matches AdminRejectResponse", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ booking_id: 5, status: "awaiting_approval" }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [], rowCount: 1 });
    const res = await request(app)
      .post("/admin/bookings/5/reject")
      .set("Authorization", "Bearer tok")
      .send({ action: "cancel" });
    expect(res.status).toBe(200);
    expectMatches(AdminRejectResponse, res.body);
    expect(res.body.status).toBe("cancelled");
  });

  it("taxonomy 200 body matches TaxonomyResponse", async () => {
    stubVerify.mockResolvedValue({ uid: "user-1" });
    // Six parallel queries: occasions, activity categories, food types, theme
    // presets, category card images, food-type card images.
    mockQuery
      .mockResolvedValueOnce({
        rows: [{ occasion_id: 1, name: "Anniversary", slug: "anniversary" }],
        rowCount: 1
      })
      .mockResolvedValueOnce({ rows: [{ category: "adventure" }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [{ food_type: "italian" }], rowCount: 1 })
      .mockResolvedValueOnce({
        rows: [{ theme_id: 1, name: "Artist's Evening", slug: "artists-evening", theme_tags: ["artsy"], image_url: null }],
        rowCount: 1
      })
      .mockResolvedValueOnce({ rows: [{ key: "adventure", image_url: "https://cdn.test/taxa/category/adventure.jpg" }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [{ key: "italian", image_url: "https://cdn.test/taxa/food-type/italian.jpg" }], rowCount: 1 });
    const res = await request(app).get("/browse/taxonomy").set("Authorization", "Bearer tok");
    expect(res.status).toBe(200);
    expectMatches(TaxonomyResponse, res.body);
    expect(res.body.activityCategories).toEqual(["adventure"]);
    expect(res.body.foodTypes).toEqual(["italian"]);
  });
});

describe("response contract: POST /bookings/:id/review", () => {
  beforeEach(() => {
    resetMocks();
    stubVerify.mockResolvedValue({ uid: "user-1" });
  });

  it("201 body matches ReviewCreatedResponse", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ user_id: 42 }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [{ status: "completed" }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [{ review_id: 7 }], rowCount: 1 });
    const res = await request(app)
      .post("/bookings/10/review")
      .set("Authorization", "Bearer tok")
      .send({ rating: 5, comment: "Top", language: "nl" });
    expect(res.status).toBe(201);
    expectMatches(ReviewCreatedResponse, res.body);
  });
});

// ════════════════════════════════════════════════════════════════════════════
// 3. CROSS-USER access — user-scoped queries must reject other users' ids.
//    The route binds (booking_id, user_id); a foreign id returns 0 rows → 404.
// ════════════════════════════════════════════════════════════════════════════
describe("cross-user access: a booking owned by another user is invisible", () => {
  beforeEach(() => {
    resetMocks();
    stubVerify.mockResolvedValue({ uid: "user-1" });
  });

  it("GET /bookings/:id → 404 not_found for a foreign booking id", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ user_id: 42 }], rowCount: 1 }) // caller is user 42
      .mockResolvedValueOnce({ rows: [], rowCount: 0 }); // (id, user 42) matches nothing
    const res = await request(app).get("/bookings/999").set("Authorization", "Bearer tok");
    expect(res.status).toBe(404);
    expect(res.body.error).toBe("not_found");
  });

  it("POST /bookings/:id/review → 404 not_found for a foreign booking id", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ user_id: 42 }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 });
    const res = await request(app)
      .post("/bookings/999/review")
      .set("Authorization", "Bearer tok")
      .send({ rating: 4 });
    expect(res.status).toBe(404);
    expect(res.body.error).toBe("not_found");
  });

  it("the user-scoped review SQL binds both booking_id and user_id", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ user_id: 42 }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 });
    await request(app)
      .post("/bookings/999/review")
      .set("Authorization", "Bearer tok")
      .send({ rating: 4 });
    // Second query = the booking lookup. It must be parameterised by (id, userId).
    const lookupCall = mockQuery.mock.calls[1];
    expect(lookupCall?.[0]).toMatch(/user_id\s*=\s*\$2/);
    expect(lookupCall?.[1]).toEqual([999, 42]);
  });
});

// ════════════════════════════════════════════════════════════════════════════
// 4. ILLEGAL state jumps — the locked 10-state machine + the routes that guard it.
// ════════════════════════════════════════════════════════════════════════════
describe("state machine contract: illegal jumps are rejected", () => {
  it("exposes exactly the 10 PRD §5 states", () => {
    expect(BOOKING_STATUSES).toHaveLength(10);
  });

  it("rejects representative illegal jumps directly", () => {
    expect(canTransition("queued", "confirmed")).toBe(false);
    expect(canTransition("queued", "completed")).toBe(false);
    expect(canTransition("awaiting_approval", "matching")).toBe(false); // the gated re-match edge
    expect(canTransition("day_of", "cancelled")).toBe(false);
    expect(() => assertTransition("queued", "approved")).toThrow(/Illegal/);
  });

  it("treats terminal states as sinks (no outgoing edge)", () => {
    for (const term of TERMINAL_STATUSES) {
      for (const to of BOOKING_STATUSES) {
        expect(canTransition(term as BookingStatus, to)).toBe(false);
      }
    }
  });

  it("isBookingStatus rejects values outside the locked set", () => {
    expect(isBookingStatus("queued")).toBe(true);
    expect(isBookingStatus("paid")).toBe(false);
  });

  it("approve route → 409 wrong_state when booking is not awaiting_approval", async () => {
    resetMocks();
    stubVerify.mockResolvedValue({ uid: "admin-uid" });
    mockQuery.mockResolvedValueOnce({ rows: [{ booking_id: 5, status: "queued" }], rowCount: 1 });
    const res = await request(app).post("/admin/bookings/5/approve").set("Authorization", "Bearer tok");
    expect(res.status).toBe(409);
    expectMatches(WrongStateResponse, res.body);
    expect(res.body.currentStatus).toBe("queued");
  });

  it("reject route → 409 wrong_state when booking is not awaiting_approval", async () => {
    resetMocks();
    stubVerify.mockResolvedValue({ uid: "admin-uid" });
    mockQuery.mockResolvedValueOnce({ rows: [{ booking_id: 5, status: "confirmed" }], rowCount: 1 });
    const res = await request(app)
      .post("/admin/bookings/5/reject")
      .set("Authorization", "Bearer tok")
      .send({ action: "cancel" });
    expect(res.status).toBe(409);
    expectMatches(WrongStateResponse, res.body);
  });

  it("reject(rematch) → 501 because awaiting_approval → matching is not yet a legal edge", async () => {
    resetMocks();
    stubVerify.mockResolvedValue({ uid: "admin-uid" });
    mockQuery.mockResolvedValueOnce({ rows: [{ booking_id: 5, status: "awaiting_approval" }], rowCount: 1 });
    const res = await request(app)
      .post("/admin/bookings/5/reject")
      .set("Authorization", "Bearer tok")
      .send({ action: "rematch" });
    expect(res.status).toBe(501);
    expect(res.body.error).toBe("rematch_not_enabled");
    expect(stubDispatch).not.toHaveBeenCalled();
  });

  it("review route → 409 not_completed when the booking has not reached completed", async () => {
    resetMocks();
    stubVerify.mockResolvedValue({ uid: "user-1" });
    mockQuery
      .mockResolvedValueOnce({ rows: [{ user_id: 42 }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [{ status: "confirmed" }], rowCount: 1 });
    const res = await request(app)
      .post("/bookings/10/review")
      .set("Authorization", "Bearer tok")
      .send({ rating: 4 });
    expect(res.status).toBe(409);
    expect(res.body.error).toBe("not_completed");
  });
});

// ════════════════════════════════════════════════════════════════════════════
// 5. MALFORMED payloads at the HTTP boundary → 422 validation envelope.
// ════════════════════════════════════════════════════════════════════════════
describe("malformed payloads → 422 validation envelope", () => {
  beforeEach(() => {
    resetMocks();
    stubVerify.mockResolvedValue({ uid: "user-1" });
    mockQuery.mockResolvedValue({ rows: [{ user_id: 42 }], rowCount: 1 });
    mockWithTransaction.mockImplementation(async (fn: (c: unknown) => Promise<unknown>) =>
      fn({ query: vi.fn().mockResolvedValue({ rows: [{ booking_id: 99 }], rowCount: 1 }) })
    );
  });

  const cases: Array<[string, string, Record<string, unknown>]> = [
    ["POST /bookings missing required date", "/bookings", { ...BASE_BOOKING }],
    ["POST /bookings bad enum travelMode", "/bookings", { ...BASE_BOOKING, date: nextFriday(), travelMode: "teleport" }],
    ["POST /bookings themed without themeId", "/bookings", { ...BASE_BOOKING, date: nextFriday(), type: "themed" }],
    ["POST /quiz out-of-range axis", "/quiz", { axes: { active_calm: 99 }, categoryVector: {} }],
    ["POST /bookings/:id/review rating out of range", "/bookings/10/review", { rating: 9 }]
  ];

  for (const [name, path, body] of cases) {
    it(`${name} → 422 with a Zod issues array`, async () => {
      const res = await request(app).post(path).set("Authorization", "Bearer tok").send(body);
      expect(res.status).toBe(422);
      expectMatches(ValidationErrorResponse, res.body);
    });
  }
});
