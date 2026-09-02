/**
 * E2E test mode — API behavior (J7, spec D8).
 *
 * Covers the two api-side cascades:
 *   1. Lead-time: same-day bookings accepted ONLY with E2E_TEST_MODE=1
 *      (MIN_LEAD_DAYS effectively 0); rejected without the flag and when
 *      NODE_ENV=production (hard refusal). Past dates stay rejected either way.
 *   2. Auth bypass: `Authorization: Bearer e2e-uid:<uid>` authenticates ONLY
 *      in test mode; with the flag off or in production the token falls
 *      through to the real Firebase verifier and is rejected — the bypass
 *      code path is completely inert. requireAdmin composes on top: an e2e
 *      uid in the adminUids allowlist gets admin, others get 403.
 *
 * No live Postgres, no network — same idiom as api.test.ts.
 */
import { describe, it, expect, vi, beforeEach, afterEach, afterAll } from "vitest";
import request from "supertest";
import { createApp, type AppDeps } from "../app.js";

// ─── Mock @novel/db ────────────────────────────────────────────────────────
vi.mock("@novel/db", () => ({
  query: vi.fn(),
  withTransaction: vi.fn(),
  getPool: vi.fn(),
  closePool: vi.fn(),
  fixtures: {},
}));

vi.mock("../lib/mailer.js", () => ({ sendEmail: vi.fn().mockResolvedValue(undefined) }));

import { query, withTransaction } from "@novel/db";
const mockQuery = query as ReturnType<typeof vi.fn>;
const mockWithTransaction = withTransaction as ReturnType<typeof vi.fn>;

// ─── Env harness ───────────────────────────────────────────────────────────
// isE2ETestMode() reads process.env at call time; save/restore around every test.
const ENV_KEYS = ["E2E_TEST_MODE", "NODE_ENV"] as const;
const savedEnv: Record<string, string | undefined> = {};

beforeEach(() => {
  for (const k of ENV_KEYS) savedEnv[k] = process.env[k];
  delete process.env["E2E_TEST_MODE"];
  vi.clearAllMocks();
});

afterEach(() => {
  for (const k of ENV_KEYS) {
    if (savedEnv[k] === undefined) delete process.env[k];
    else process.env[k] = savedEnv[k];
  }
  vi.useRealTimers();
});

// ─── App factory (api.test.ts idiom) ───────────────────────────────────────
// The real verifier always rejects here — an `e2e-uid:` bearer only ever
// authenticates through the bypass branch, never through this stub.
const stubVerify = vi.fn();
const stubDispatch = vi.fn();

function makeApp(overrides?: Partial<AppDeps>) {
  return createApp({
    verifyToken: stubVerify,
    dispatch: stubDispatch,
    adminUids: ["e2e-admin-uid"],
    ...overrides,
  });
}

const BASE_BOOKING = {
  type: "single",
  groupSize: 2,
  budgetTier: 3,
  startTimePref: "20:00",
  language: "nl",
  maxDistanceKm: 20,
  travelMode: "car",
  slots: [{ slotType: "activity" }],
};

// 2026-08-07 is a Friday — passes the (untouched) weekday check.
const FRIDAY = "2026-08-07";
const PREVIOUS_FRIDAY = "2026-07-31";

/** Pin only Date (not timers — supertest needs real sockets) to a Friday afternoon. */
function pinClockToFridayAfternoon() {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(`${FRIDAY}T15:00:00Z`));
}

function primeBookingDbMocks() {
  stubVerify.mockResolvedValue({ uid: "user-1", email: "test@example.com" });
  mockQuery.mockResolvedValue({
    rows: [{ user_id: 42, terms_accepted_at: "2026-01-01T00:00:00Z" }],
    rowCount: 1,
  });
  mockWithTransaction.mockImplementation(async (fn: (c: unknown) => Promise<unknown>) => {
    const fakeClient = {
      query: vi.fn().mockResolvedValue({ rows: [{ booking_id: 99 }], rowCount: 1 }),
    };
    return fn(fakeClient);
  });
}

const postSameDayBooking = (app: ReturnType<typeof createApp>, date = FRIDAY) =>
  request(app)
    .post("/bookings")
    .set("Authorization", "Bearer tok")
    .send({ ...BASE_BOOKING, date });

// ─── Lead-time cascade ─────────────────────────────────────────────────────

describe("POST /bookings — same-day lead time (J7, spec D8)", () => {
  beforeEach(() => {
    pinClockToFridayAfternoon();
    primeBookingDbMocks();
  });

  it("accepts a same-day booking when E2E_TEST_MODE=1", async () => {
    process.env["E2E_TEST_MODE"] = "1";

    const res = await postSameDayBooking(makeApp());

    expect(res.status).toBe(201);
    expect(res.body).toHaveProperty("bookingId");
    expect(stubDispatch).toHaveBeenCalledWith("match", expect.any(Number));
  });

  it("rejects the same booking with 422 lead_time when the flag is off", async () => {
    const res = await postSameDayBooking(makeApp());

    expect(res.status).toBe(422);
    expect(res.body.error).toBe("lead_time");
  });

  it("rejects it in production even with E2E_TEST_MODE=1 (hard refusal)", async () => {
    process.env["E2E_TEST_MODE"] = "1";
    process.env["NODE_ENV"] = "production";
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    const res = await postSameDayBooking(makeApp());

    expect(res.status).toBe(422);
    expect(res.body.error).toBe("lead_time");
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it("still rejects PAST dates in test mode (only same-day+future is opened up)", async () => {
    process.env["E2E_TEST_MODE"] = "1";

    const res = await postSameDayBooking(makeApp(), PREVIOUS_FRIDAY);

    expect(res.status).toBe(422);
    expect(res.body.error).toBe("lead_time");
  });
});

// ─── Weekday relaxation (J8) ───────────────────────────────────────────────

describe("POST /bookings — any-weekday relaxation (J8, spec D9)", () => {
  // 2026-08-05 is a Wednesday — fails the prod Fri/Sat check.
  const WEDNESDAY = "2026-08-05";

  beforeEach(() => {
    // Pin to Wednesday afternoon so same-day lead time is also in play.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(`${WEDNESDAY}T15:00:00Z`));
    primeBookingDbMocks();
  });

  it("accepts a Wednesday booking when E2E_TEST_MODE=1 (test mode only)", async () => {
    process.env["E2E_TEST_MODE"] = "1";

    const res = await postSameDayBooking(makeApp(), WEDNESDAY);

    expect(res.status).toBe(201);
    expect(res.body).toHaveProperty("bookingId");
  });

  it("still rejects a Wednesday with 422 weekday when the flag is off", async () => {
    // Give it lead time so ONLY the weekday check can reject: next Wednesday.
    const NEXT_WEDNESDAY = "2026-08-12";

    const res = await postSameDayBooking(makeApp(), NEXT_WEDNESDAY);

    expect(res.status).toBe(422);
    expect(res.body.error).toBe("weekday");
  });

  it("rejects a Wednesday in production even with E2E_TEST_MODE=1 (hard refusal)", async () => {
    process.env["E2E_TEST_MODE"] = "1";
    process.env["NODE_ENV"] = "production";
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    const res = await postSameDayBooking(makeApp(), "2026-08-12");

    expect(res.status).toBe(422);
    expect(res.body.error).toBe("weekday");
    warn.mockRestore();
  });
});

// ─── Auth bypass ───────────────────────────────────────────────────────────

describe("requireAuth — e2e-uid bearer bypass (J7, spec D8)", () => {
  beforeEach(() => {
    // Real verifier rejects everything, including e2e-uid tokens that fall through.
    stubVerify.mockRejectedValue(new Error("invalid firebase token"));
    // GET /me: upsert row + taste-profile row share this shape.
    mockQuery.mockResolvedValue({
      rows: [{ user_id: 7, language: "nl", terms_accepted_at: null }],
      rowCount: 1,
    });
  });

  it("authenticates as the given uid when E2E_TEST_MODE=1 (real verifier untouched)", async () => {
    process.env["E2E_TEST_MODE"] = "1";

    const res = await request(makeApp())
      .get("/me")
      .set("Authorization", "Bearer e2e-uid:e2e-user-abc");

    expect(res.status).toBe(200);
    expect(res.body.uid).toBe("e2e-user-abc");
    expect(stubVerify).not.toHaveBeenCalled();
    // User row resolved the same way as the real path: /me upserts by firebase_uid.
    const upsertCall = mockQuery.mock.calls[0] as [string, unknown[]];
    expect(upsertCall[0]).toContain("INSERT INTO users");
    expect(upsertCall[1][0]).toBe("e2e-user-abc");
  });

  it("rejects the bypass header when the flag is off (falls through to real verify)", async () => {
    const res = await request(makeApp())
      .get("/me")
      .set("Authorization", "Bearer e2e-uid:e2e-user-abc");

    expect(res.status).toBe(401);
    expect(res.body.error).toBe("invalid_token");
    // Inert: the token reached the REAL verifier, exactly as before J7.
    expect(stubVerify).toHaveBeenCalledWith("e2e-uid:e2e-user-abc");
  });

  it("rejects the bypass header when NODE_ENV=production even with E2E_TEST_MODE=1", async () => {
    process.env["E2E_TEST_MODE"] = "1";
    process.env["NODE_ENV"] = "production";
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    const res = await request(makeApp())
      .get("/me")
      .set("Authorization", "Bearer e2e-uid:e2e-user-abc");

    expect(res.status).toBe(401);
    expect(res.body.error).toBe("invalid_token");
    expect(stubVerify).toHaveBeenCalledWith("e2e-uid:e2e-user-abc");
    warn.mockRestore();
  });

  it("rejects malformed e2e uids (empty / bad charset) even in test mode", async () => {
    process.env["E2E_TEST_MODE"] = "1";

    for (const bad of ["e2e-uid:", "e2e-uid:has space", "e2e-uid:semi;colon"]) {
      const res = await request(makeApp()).get("/me").set("Authorization", `Bearer ${bad}`);
      expect(res.status).toBe(401);
    }
    expect(stubVerify).not.toHaveBeenCalled();
  });

  it("requireAdmin composes: allowlisted e2e uid gets admin, others get 403", async () => {
    process.env["E2E_TEST_MODE"] = "1";
    const app = makeApp();

    const asAdmin = await request(app)
      .get("/admin/check")
      .set("Authorization", "Bearer e2e-uid:e2e-admin-uid");
    expect(asAdmin.status).toBe(200);
    expect(asAdmin.body).toEqual({ isAdmin: true });

    const asUser = await request(app)
      .get("/admin/check")
      .set("Authorization", "Bearer e2e-uid:plain-user");
    expect(asUser.status).toBe(403);
    expect(asUser.body.error).toBe("forbidden");
  });
});

afterAll(() => {
  vi.useRealTimers();
});
