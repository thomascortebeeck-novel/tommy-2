/**
 * /me and /browse route tests (NOVA-142).
 *
 * Covers:
 *  - Auth guard: 401 on every protected endpoint when Authorization header is absent.
 *  - GET /me — upsert user + taste-profile-done flag.
 *  - GET /me/profile — full profile data.
 *  - PATCH /me — update editable profile fields.
 *  - PATCH /me/restrictions — replace restrictions + cuisine blocklist.
 *  - PATCH /me/interests — replace interests array.
 *  - GET /me/taste-profile — return current axes.
 *  - GET /browse — filtered activities + restaurants.
 *
 * Same DB-mock strategy as api.test.ts: @novel/db fully mocked, verifyToken injected.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";
import { createApp, type AppDeps } from "../app.js";
import { clearBrowseCache } from "../lib/browseCache.js";

// ── Mock @novel/db ────────────────────────────────────────────────────────────
// Stub only the POOL surface — a real getPool() would try to connect. The C1
// repositories are pure (they act on the executor passed in, never the pool),
// so keep the real ones: the routes then exercise the real repository SQL
// against the mocked client below.
vi.mock("@novel/db", async (importOriginal) => {
  const mockQuery = vi.fn();
  const mockWithTransaction = vi.fn();
  return {
    ...(await importOriginal<typeof import("@novel/db")>()),
    query: mockQuery,
    withTransaction: mockWithTransaction,
    getPool: vi.fn(),
    closePool: vi.fn(),
    fixtures: {},
  };
});

// Task 6: account_created lifecycle trigger — spy so we can assert it fires only
// on a real first-time signup (xmax=0 → is_new true). enqueueDepsFromApp stays real.
vi.mock("../lib/marketing/enqueue.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../lib/marketing/enqueue.js")>();
  return {
    ...actual,
    enqueueTriggeredEmails: vi.fn().mockResolvedValue(undefined),
  };
});

// NOVA-316 (Task 7): GET /me now also enqueues a branded verification mail on a
// real first-time signup. Mocked here (not exercised — see
// me-email-verification.test.ts for that) so the existing is_new=true test above
// doesn't pick up a stray `query()` call (would shift the mockQuery queue meant
// for the taste-profile check) or a real, unmocked getAdminAuth() call.
vi.mock("../lib/email-verification.js", () => ({
  enqueueVerificationEmail: vi.fn().mockResolvedValue(undefined),
  syncVerificationStatus: vi.fn().mockResolvedValue(true),
}));
vi.mock("../auth/firebase.js", () => ({ getAdminAuth: () => ({}) }));

import { query, withTransaction } from "@novel/db";
import { enqueueTriggeredEmails } from "../lib/marketing/enqueue.js";
const mockQuery = query as ReturnType<typeof vi.fn>;
const mockWithTransaction = withTransaction as ReturnType<typeof vi.fn>;
const mockEnqueueTriggered = enqueueTriggeredEmails as ReturnType<typeof vi.fn>;

// ── App factory ───────────────────────────────────────────────────────────────

const stubVerify = vi.fn().mockResolvedValue({ uid: "user-1", email: "a@b.com", name: "Ada" });
const stubDispatch = vi.fn();

function makeApp(overrides: Partial<AppDeps> = {}) {
  return createApp({
    verifyToken: stubVerify,
    dispatch: stubDispatch,
    adminUids: ["admin-uid"],
    ...overrides,
  });
}

const app = makeApp();

// ── Auth guard sweep ──────────────────────────────────────────────────────────

const PROTECTED_ROUTES: Array<[string, () => request.Test]> = [
  ["GET /me",                   () => request(app).get("/me")],
  ["GET /me/profile",           () => request(app).get("/me/profile")],
  ["PATCH /me",                 () => request(app).patch("/me").send({})],
  ["PATCH /me/address",         () => request(app).patch("/me/address").send({ homeAddress: "x" })],
  ["GET /me/notifications",     () => request(app).get("/me/notifications")],
  ["PATCH /me/restrictions",    () => request(app).patch("/me/restrictions").send({})],
  ["PATCH /me/interests",       () => request(app).patch("/me/interests").send({ interests: [] })],
  ["GET /me/taste-profile",     () => request(app).get("/me/taste-profile")],
  ["PATCH /me/taste-profile",   () => request(app).patch("/me/taste-profile").send({})],
  ["GET /me/export",            () => request(app).get("/me/export")],
  ["POST /me/consent",          () => request(app).post("/me/consent").send({})],
  ["PATCH /me/consent",         () => request(app).patch("/me/consent").send({})],
  ["POST /me/push-subscriptions",   () => request(app).post("/me/push-subscriptions").send({ token: "t" })],
  ["DELETE /me/push-subscriptions", () => request(app).delete("/me/push-subscriptions").send({})],
  // GET /browse + /browse/taxonomy are PUBLIC since the IA restructure
  // (guest discovery hub) — covered by their own guest tests below.
  ["POST /quiz",                () => request(app).post("/quiz").send({})],
  ["POST /bookings",            () => request(app).post("/bookings").send({})],
];

describe("Auth guard — 401 on all protected routes (NOVA-142)", () => {
  beforeEach(() => vi.clearAllMocks());

  for (const [label, makeRequest] of PROTECTED_ROUTES) {
    it(`returns 401 without Authorization header on ${label}`, async () => {
      const res = await makeRequest();
      expect(res.status).toBe(401);
    });
  }
});

// ── GET /me ───────────────────────────────────────────────────────────────────

describe("GET /me", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    stubVerify.mockResolvedValue({ uid: "user-1", email: "a@b.com", name: "Ada" });
  });

  it("upserts the user and returns identity + tasteProfileDone=false when no profile row", async () => {
    // First query: upsert user; second: taste profile check
    mockQuery
      .mockResolvedValueOnce({
        rows: [{ user_id: 7, language: "nl", terms_accepted_at: "2026-01-01T00:00:00Z" }],
        rowCount: 1,
      })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 });

    const res = await request(app).get("/me").set("Authorization", "Bearer tok");

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      uid: "user-1",
      userId: 7,
      email: "a@b.com",
      language: "nl",
      tasteProfileDone: false,
      termsAccepted: true,
    });
  });

  it("returns tasteProfileDone=true when user_taste_profile row exists", async () => {
    mockQuery
      .mockResolvedValueOnce({
        rows: [{ user_id: 7, language: "nl", terms_accepted_at: "2026-01-01T00:00:00Z" }],
        rowCount: 1,
      })
      .mockResolvedValueOnce({ rows: [{ user_id: 7 }], rowCount: 1 });

    const res = await request(app).get("/me").set("Authorization", "Bearer tok");

    expect(res.status).toBe(200);
    expect(res.body.tasteProfileDone).toBe(true);
  });

  it("fires account_created ONLY on a brand-new user (is_new=true from xmax=0)", async () => {
    mockQuery
      .mockResolvedValueOnce({
        rows: [{ user_id: 7, language: "nl", terms_accepted_at: null, is_new: true }],
        rowCount: 1,
      })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 });

    const res = await request(app).get("/me").set("Authorization", "Bearer tok");
    expect(res.status).toBe(200);
    expect(mockEnqueueTriggered).toHaveBeenCalledTimes(1);
    expect(mockEnqueueTriggered).toHaveBeenCalledWith(
      expect.anything(),
      "account_created",
      { userId: 7 },
    );
  });

  it("does NOT fire account_created on a returning user (is_new=false, email refresh)", async () => {
    mockQuery
      .mockResolvedValueOnce({
        rows: [{ user_id: 7, language: "nl", terms_accepted_at: "2026-01-01T00:00:00Z", is_new: false }],
        rowCount: 1,
      })
      .mockResolvedValueOnce({ rows: [{ user_id: 7 }], rowCount: 1 });

    const res = await request(app).get("/me").set("Authorization", "Bearer tok");
    expect(res.status).toBe(200);
    expect(mockEnqueueTriggered).not.toHaveBeenCalled();
  });
});

// ── GET /me/profile ───────────────────────────────────────────────────────────

describe("GET /me/profile", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    stubVerify.mockResolvedValue({ uid: "user-1" });
  });

  it("returns 404 when user is not found", async () => {
    mockQuery.mockResolvedValue({ rows: [], rowCount: 0 });

    const res = await request(app).get("/me/profile").set("Authorization", "Bearer tok");

    expect(res.status).toBe(404);
    expect(res.body.error).toBe("user_not_found");
  });

  it("returns full profile for an existing user", async () => {
    const user = {
      user_id: 5,
      first_name: "Ada",
      last_name: "Lovelace",
      email: "a@b.com",
      phone: null,
      dob: null,
      city: "Antwerp",
      interests: ["cycling", "art"],
      marketing_opt_in: false,
      advertising_opt_in: true,
      terms_accepted_at: "2026-01-01T00:00:00Z",
      terms_version: "1.0",
      whatsapp_enabled: true,
    };

    mockQuery
      .mockResolvedValueOnce({ rows: [user], rowCount: 1 })       // profile query
      .mockResolvedValueOnce({ rows: [{ planned: "2", past: "1" }], rowCount: 1 }) // stats
      .mockResolvedValueOnce({ rows: [{ user_id: 5 }], rowCount: 1 })              // taste profile
      .mockResolvedValueOnce({ rows: [{ restriction: "vegan" }], rowCount: 1 })    // restrictions
      .mockResolvedValueOnce({ rows: [], rowCount: 0 });           // cuisine blocklist

    // Promise.all fires 4 parallel queries after the user load; mock as batched
    // The implementation uses Promise.all on [stats, taste, restrictions, cuisine].
    // Re-mock to handle the batched calls.
    vi.clearAllMocks();
    mockQuery
      .mockResolvedValueOnce({ rows: [user], rowCount: 1 })
      .mockResolvedValue({ rows: [{ planned: "2", past: "1" }], rowCount: 1 });

    const res = await request(app).get("/me/profile").set("Authorization", "Bearer tok");

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      userId: 5,
      firstName: "Ada",
      email: "a@b.com",
      advertisingOptIn: true,
    });
  });

  it("projects pushEnabled from user_channel_prefs (NOVA-313)", async () => {
    // Reset the queued-once results: the prior test double-mocks and leaves an
    // unconsumed once-value (a user row without push_enabled) that clearAllMocks
    // does not drain, so pin a clean queue here.
    mockQuery.mockReset();
    const user = {
      user_id: 5,
      first_name: "Ada",
      last_name: null,
      email: "a@b.com",
      phone: null,
      dob: null,
      city: null,
      interests: [],
      marketing_opt_in: false,
      terms_accepted_at: "2026-01-01T00:00:00Z",
      terms_version: "1.0",
      whatsapp_enabled: false,
      push_enabled: true,
    };
    mockQuery
      .mockResolvedValueOnce({ rows: [user], rowCount: 1 })
      .mockResolvedValue({ rows: [{ planned: "0", past: "0" }], rowCount: 1 });

    const res = await request(app).get("/me/profile").set("Authorization", "Bearer tok");

    expect(res.status).toBe(200);
    expect(res.body.pushEnabled).toBe(true);
    // The projection must read push_enabled from the channel-prefs join.
    const [sql] = mockQuery.mock.calls[0]!;
    expect(sql).toMatch(/push_enabled/);
  });
});

// ── POST/DELETE /me/push-subscriptions + pushEnabled (NOVA-313) ────────────────

describe("push subscriptions (NOVA-313)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    stubVerify.mockResolvedValue({ uid: "user-1" });
  });

  it("POST inserts a push subscription and flips push_enabled true", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ user_id: 5 }], rowCount: 1 }); // user lookup
    const clientQuery = vi.fn().mockResolvedValue({ rows: [], rowCount: 1 });
    mockWithTransaction.mockImplementation(
      async (fn: (c: unknown) => Promise<unknown>) => fn({ query: clientQuery })
    );

    const res = await request(app)
      .post("/me/push-subscriptions")
      .set("Authorization", "Bearer tok")
      .send({ token: "fcm-token-abc", userAgent: "Mozilla/5.0" });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
    // Subscription upsert with the caller's user_id + token + userAgent.
    expect(clientQuery).toHaveBeenCalledWith(
      expect.stringMatching(/INSERT INTO push_subscriptions/),
      [5, "fcm-token-abc", "Mozilla/5.0"]
    );
    // push_enabled flipped true on the prefs row.
    expect(clientQuery).toHaveBeenCalledWith(
      expect.stringMatching(/user_channel_prefs[\s\S]*push_enabled/),
      [5]
    );
  });

  it("POST refreshes a re-registered token via ON CONFLICT (fcm_token), clearing revoked_at", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ user_id: 5 }], rowCount: 1 });
    const clientQuery = vi.fn().mockResolvedValue({ rows: [], rowCount: 1 });
    mockWithTransaction.mockImplementation(
      async (fn: (c: unknown) => Promise<unknown>) => fn({ query: clientQuery })
    );

    await request(app)
      .post("/me/push-subscriptions")
      .set("Authorization", "Bearer tok")
      .send({ token: "dup-token" });

    const sub = clientQuery.mock.calls.find(
      (call: unknown[]) => /INSERT INTO push_subscriptions/.test(String(call[0]))
    );
    expect(sub).toBeDefined();
    expect(sub![0]).toMatch(/ON CONFLICT \(fcm_token\) DO UPDATE/);
    expect(sub![0]).toMatch(/revoked_at\s*=\s*NULL/);
    expect(sub![0]).toMatch(/last_seen_at\s*=\s*now\(\)/);
    // No user_agent supplied → null bound.
    expect(sub![1]).toEqual([5, "dup-token", null]);
  });

  it("POST returns 422 when token is missing", async () => {
    const res = await request(app)
      .post("/me/push-subscriptions")
      .set("Authorization", "Bearer tok")
      .send({});
    expect(res.status).toBe(422);
  });

  it("POST returns 422 when token is an empty string", async () => {
    const res = await request(app)
      .post("/me/push-subscriptions")
      .set("Authorization", "Bearer tok")
      .send({ token: "" });
    expect(res.status).toBe(422);
  });

  it("DELETE revokes the token and flips push_enabled false when no active tokens remain", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ user_id: 5 }], rowCount: 1 }); // user lookup
    const clientQuery = vi
      .fn()
      .mockResolvedValueOnce({ rows: [], rowCount: 1 }) // UPDATE revoke
      .mockResolvedValueOnce({ rows: [], rowCount: 0 }) // SELECT remaining active → none
      .mockResolvedValueOnce({ rows: [], rowCount: 1 }); // UPDATE push_enabled false
    mockWithTransaction.mockImplementation(
      async (fn: (c: unknown) => Promise<unknown>) => fn({ query: clientQuery })
    );

    const res = await request(app)
      .delete("/me/push-subscriptions")
      .set("Authorization", "Bearer tok")
      .send({ token: "fcm-token-abc" });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
    expect(clientQuery).toHaveBeenCalledWith(
      expect.stringMatching(/UPDATE push_subscriptions SET revoked_at\s*=\s*now\(\)[\s\S]*fcm_token\s*=\s*\$2/),
      [5, "fcm-token-abc"]
    );
    expect(clientQuery).toHaveBeenCalledWith(
      expect.stringMatching(/user_channel_prefs SET push_enabled\s*=\s*FALSE/),
      [5]
    );
  });

  it("DELETE keeps push_enabled true when another active token remains", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ user_id: 5 }], rowCount: 1 });
    const clientQuery = vi
      .fn()
      .mockResolvedValueOnce({ rows: [], rowCount: 1 }) // UPDATE revoke
      .mockResolvedValueOnce({ rows: [{ one: 1 }], rowCount: 1 }); // SELECT remaining → 1 active
    mockWithTransaction.mockImplementation(
      async (fn: (c: unknown) => Promise<unknown>) => fn({ query: clientQuery })
    );

    const res = await request(app)
      .delete("/me/push-subscriptions")
      .set("Authorization", "Bearer tok")
      .send({ token: "fcm-token-abc" });

    expect(res.status).toBe(200);
    const flippedFalse = clientQuery.mock.calls.some(
      (call: unknown[]) => /push_enabled\s*=\s*FALSE/.test(String(call[0]))
    );
    expect(flippedFalse).toBe(false);
  });

  it("DELETE without a token revokes ALL of the user's active tokens", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ user_id: 5 }], rowCount: 1 });
    const clientQuery = vi
      .fn()
      .mockResolvedValueOnce({ rows: [], rowCount: 2 }) // UPDATE revoke all
      .mockResolvedValueOnce({ rows: [], rowCount: 0 }) // none remain
      .mockResolvedValueOnce({ rows: [], rowCount: 1 }); // push_enabled false
    mockWithTransaction.mockImplementation(
      async (fn: (c: unknown) => Promise<unknown>) => fn({ query: clientQuery })
    );

    const res = await request(app)
      .delete("/me/push-subscriptions")
      .set("Authorization", "Bearer tok")
      .send({});

    expect(res.status).toBe(200);
    const revoke = clientQuery.mock.calls.find(
      (call: unknown[]) => /UPDATE push_subscriptions SET revoked_at/.test(String(call[0]))
    );
    expect(revoke![1]).toEqual([5]); // user_id only, no token param
  });

  it("PATCH /me/consent returns 422 when pushEnabled is not a boolean", async () => {
    const res = await request(app)
      .patch("/me/consent")
      .set("Authorization", "Bearer tok")
      .send({ pushEnabled: "yes" });

    expect(res.status).toBe(422);
    expect(res.body.error).toBe("pushEnabled must be boolean");
  });

  it("PATCH /me/consent upserts push_enabled when a boolean is provided", async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [{ user_id: 5, terms_accepted_at: null, terms_version: null }],
      rowCount: 1,
    });
    const clientQuery = vi.fn().mockResolvedValue({ rows: [], rowCount: 1 });
    mockWithTransaction.mockImplementation(
      async (fn: (c: unknown) => Promise<unknown>) => fn({ query: clientQuery })
    );

    const res = await request(app)
      .patch("/me/consent")
      .set("Authorization", "Bearer tok")
      .send({ pushEnabled: true });

    expect(res.status).toBe(200);
    expect(clientQuery).toHaveBeenCalledWith(
      expect.stringMatching(/user_channel_prefs[\s\S]*push_enabled/),
      [5, true]
    );
  });
});

describe("PATCH /me — profile field validation (F9)", () => {
  it("returns 422 on a malformed dob (previously 500'd on the ::date cast)", async () => {
    const res = await request(app)
      .patch("/me")
      .set("Authorization", "Bearer tok")
      .send({ firstName: "A", dob: "not-a-date" });
    expect(res.status).toBe(422);
    expect(res.body.error).toBe("invalid_dob");
  });

  it("returns 422 on a phone that fails the E.164 check (no longer bypassed)", async () => {
    const res = await request(app)
      .patch("/me")
      .set("Authorization", "Bearer tok")
      .send({ phone: "abc123" });
    expect(res.status).toBe(422);
    expect(res.body.error).toBe("invalid_phone");
  });

  it("accepts valid fields and stores the NORMALISED phone (mirrors /me/phone)", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 1 });
    const res = await request(app)
      .patch("/me")
      .set("Authorization", "Bearer tok")
      .send({ firstName: "Sam", phone: "+32 (470) 00-00-01", dob: "1990-05-01", city: "Antwerpen" });
    expect(res.status).toBe(200);
    const update = mockQuery.mock.calls.find(([sql]) => String(sql).includes("UPDATE users SET"));
    expect(update).toBeDefined();
    expect(update![1][3]).toBe("+32470000001"); // formatting stripped
  });
});

// ── Advertising opt-in — onboarding + profile (NOVA-311, Task 7) ──────────────
// Mirrors the marketingOptIn write path: users.advertising_opt_in(+_at) plus an
// append-only user_consent_log row (kind='advertising'). PATCH appends the log
// row ONLY on an actual change (append-once-per-change); onboarding
// (change_source='signup') always writes when the field is present.

describe("Advertising opt-in (NOVA-311)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // mockReset (not just clear) flushes any leftover mockResolvedValueOnce queue
    // from earlier describe blocks — clearAllMocks keeps the once-queue, which
    // would otherwise leak a stale user row into the first query here.
    mockQuery.mockReset();
    mockWithTransaction.mockReset();
    stubVerify.mockResolvedValue({ uid: "user-1" });
  });

  /** Collect every tx client.query([sql, params]) so we can assert the writes. */
  function collectTxCalls(): Array<[string, ReadonlyArray<unknown>]> {
    const txCalls: Array<[string, ReadonlyArray<unknown>]> = [];
    mockWithTransaction.mockImplementation(async (fn: (c: unknown) => Promise<unknown>) => {
      const client = {
        query: vi
          .fn()
          .mockImplementation(async (sql: string, params?: ReadonlyArray<unknown>) => {
            txCalls.push([sql, params ?? []]);
            return { rows: [], rowCount: 1 };
          }),
      };
      return fn(client);
    });
    return txCalls;
  }

  // ── onboarding / terms setter (POST /me/consent) ──
  it("onboarding: advertisingOptIn:true flips the column + appends kind='advertising' (change_source='signup')", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ user_id: 42 }], rowCount: 1 }); // SELECT user_id
    const txCalls = collectTxCalls();

    const res = await request(app)
      .post("/me/consent")
      .set("Authorization", "Bearer tok")
      .send({ termsAccepted: true, marketingOptIn: false, advertisingOptIn: true });

    expect(res.status).toBe(201);

    const advUpdate = txCalls.find(
      ([sql]) => sql.includes("UPDATE users") && sql.includes("advertising_opt_in"),
    );
    expect(advUpdate).toBeDefined();
    expect(advUpdate![0]).toContain("advertising_opt_in_at = now()");
    expect(advUpdate![1]).toEqual([42, true]);

    const advInsert = txCalls.find(
      ([sql]) => sql.includes("INSERT INTO user_consent_log") && sql.includes("'advertising'"),
    );
    expect(advInsert).toBeDefined();
    expect(advInsert![0]).toContain("'signup'");
    expect(advInsert![1]).toContain(true);
  });

  it("onboarding: advertisingOptIn is optional — omitting it writes no advertising row", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ user_id: 42 }], rowCount: 1 });
    const txCalls = collectTxCalls();

    const res = await request(app)
      .post("/me/consent")
      .set("Authorization", "Bearer tok")
      .send({ termsAccepted: true, marketingOptIn: true });

    expect(res.status).toBe(201);
    const advWrites = txCalls.filter(([sql]) => sql.includes("'advertising'"));
    expect(advWrites).toHaveLength(0);
  });

  it("onboarding: returns 422 when advertisingOptIn is not a boolean", async () => {
    const res = await request(app)
      .post("/me/consent")
      .set("Authorization", "Bearer tok")
      .send({ termsAccepted: true, marketingOptIn: false, advertisingOptIn: "yes" });

    expect(res.status).toBe(422);
    expect(res.body.error).toBe("advertisingOptIn must be boolean");
  });

  // ── profile edit (PATCH /me/consent) ──
  it("profile: advertisingOptIn:true flips the column + appends kind='advertising' (change_source='profile')", async () => {
    // SELECT returns current advertising_opt_in=false → true is a change.
    mockQuery.mockResolvedValueOnce({
      rows: [
        {
          user_id: 42,
          terms_accepted_at: "2026-01-01T00:00:00Z",
          terms_version: "v1",
          marketing_opt_in: false,
          advertising_opt_in: false,
        },
      ],
      rowCount: 1,
    });
    const txCalls = collectTxCalls();

    const res = await request(app)
      .patch("/me/consent")
      .set("Authorization", "Bearer tok")
      .send({ advertisingOptIn: true });

    expect(res.status).toBe(200);

    const advUpdate = txCalls.find(
      ([sql]) => sql.includes("UPDATE users") && sql.includes("advertising_opt_in"),
    );
    expect(advUpdate).toBeDefined();
    expect(advUpdate![1]).toEqual([42, true]);

    const advInsert = txCalls.find(
      ([sql]) => sql.includes("INSERT INTO user_consent_log") && sql.includes("'advertising'"),
    );
    expect(advInsert).toBeDefined();
    expect(advInsert![0]).toContain("'profile'");
  });

  it("profile: a repeat PATCH with the SAME advertising value appends NO new consent-log row", async () => {
    // SELECT returns current advertising_opt_in=true → sending true is unchanged.
    mockQuery.mockResolvedValueOnce({
      rows: [
        {
          user_id: 42,
          terms_accepted_at: "2026-01-01T00:00:00Z",
          terms_version: "v1",
          marketing_opt_in: false,
          advertising_opt_in: true,
        },
      ],
      rowCount: 1,
    });
    const txCalls = collectTxCalls();

    const res = await request(app)
      .patch("/me/consent")
      .set("Authorization", "Bearer tok")
      .send({ advertisingOptIn: true });

    expect(res.status).toBe(200);
    const advInsert = txCalls.filter(
      ([sql]) => sql.includes("INSERT INTO user_consent_log") && sql.includes("'advertising'"),
    );
    expect(advInsert).toHaveLength(0);
  });

  it("profile: returns 422 when advertisingOptIn is not a boolean", async () => {
    const res = await request(app)
      .patch("/me/consent")
      .set("Authorization", "Bearer tok")
      .send({ advertisingOptIn: "nope" });

    expect(res.status).toBe(422);
    expect(res.body.error).toBe("advertisingOptIn must be boolean");
  });
});

// ── PATCH /me ────────────────────────────────────────────────────────────────

describe("PATCH /me", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    stubVerify.mockResolvedValue({ uid: "user-1" });
    mockQuery.mockResolvedValue({ rows: [], rowCount: 1 });
  });

  it("updates profile fields and returns ok:true", async () => {
    const res = await request(app)
      .patch("/me")
      .set("Authorization", "Bearer tok")
      .send({ firstName: "Ada", lastName: "L", phone: null, dob: null, city: "Ghent" });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
  });
});

// ── PATCH /me/address (booking funnel, operator 2026-07-22) ──────────────────

describe("PATCH /me/address", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    stubVerify.mockResolvedValue({ uid: "user-1" });
    mockQuery.mockResolvedValue({ rows: [], rowCount: 1 });
  });

  it("persists address + coords scoped to the caller's uid", async () => {
    const res = await request(app)
      .patch("/me/address")
      .set("Authorization", "Bearer tok")
      .send({ homeAddress: "Meir 1, 2000 Antwerpen", homeLat: 51.2194, homeLng: 4.4025 });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
    const [sql, params] = mockQuery.mock.calls[0]! as [string, unknown[]];
    expect(sql).toContain("UPDATE users SET home_address");
    expect(params).toEqual(["user-1", "Meir 1, 2000 Antwerpen", 51.2194, 4.4025]);
  });

  it("accepts address-only (no-Places fallback) with NULL coords", async () => {
    const res = await request(app)
      .patch("/me/address")
      .set("Authorization", "Bearer tok")
      .send({ homeAddress: "Kerkstraat 12, 2018 Antwerpen" });

    expect(res.status).toBe(200);
    const [, params] = mockQuery.mock.calls[0]! as [string, unknown[]];
    expect(params).toEqual(["user-1", "Kerkstraat 12, 2018 Antwerpen", null, null]);
  });

  it("422s on empty address, out-of-range coords, and a dangling half-pair", async () => {
    for (const body of [
      { homeAddress: "   " },
      { homeAddress: "Meir 1", homeLat: 123, homeLng: 4.4 },
      { homeAddress: "Meir 1", homeLat: 51.2 }, // lat without lng
      { homeAddress: "x".repeat(301) },
    ]) {
      const res = await request(app)
        .patch("/me/address")
        .set("Authorization", "Bearer tok")
        .send(body);
      expect(res.status).toBe(422);
    }
    expect(mockQuery).not.toHaveBeenCalled();
  });
});

// ── GET /me/notifications (bell feed, operator 2026-07-22) ───────────────────

describe("GET /me/notifications", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    stubVerify.mockResolvedValue({ uid: "user-1" });
  });

  it("returns the user's sent push messages, camelCased, newest first", async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [
        { id: "12", title: "Jullie avond komt eraan", body: "Nog 2 dagen!", deep_link: "/bookings/7", kind: "transactional", sent_at: "2026-07-21T10:00:00Z" },
        { id: "11", title: "Nieuw thema", body: "Halloween staat live.", deep_link: null, kind: "marketing", sent_at: "2026-07-20T09:00:00Z" },
      ],
      rowCount: 2,
    });

    const res = await request(app).get("/me/notifications").set("Authorization", "Bearer tok");

    expect(res.status).toBe(200);
    expect(res.body.notifications).toHaveLength(2);
    expect(res.body.notifications[0]).toEqual({
      id: 12,
      title: "Jullie avond komt eraan",
      body: "Nog 2 dagen!",
      deepLink: "/bookings/7",
      kind: "transactional",
      sentAt: "2026-07-21T10:00:00Z",
    });
    const [sql, params] = mockQuery.mock.calls[0]! as [string, unknown[]];
    expect(sql).toContain("delivery_status = 'sent'");
    expect(sql).toContain("LIMIT 20");
    expect(params).toEqual(["user-1"]);
  });
});

// ── PATCH /me/restrictions ────────────────────────────────────────────────────

describe("PATCH /me/restrictions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    stubVerify.mockResolvedValue({ uid: "user-1" });
  });

  it("returns 422 when restrictions is not an array", async () => {
    const res = await request(app)
      .patch("/me/restrictions")
      .set("Authorization", "Bearer tok")
      .send({ restrictions: "vegan" });

    expect(res.status).toBe(422);
  });

  it("returns 422 when cuisineBlocklist is not an array", async () => {
    const res = await request(app)
      .patch("/me/restrictions")
      .set("Authorization", "Bearer tok")
      .send({ cuisineBlocklist: "sushi" });

    expect(res.status).toBe(422);
  });

  it("replaces restrictions and returns ok:true", async () => {
    mockQuery.mockResolvedValue({ rows: [{ user_id: 5 }], rowCount: 1 });
    mockWithTransaction.mockImplementation(async (fn: (c: unknown) => Promise<unknown>) => {
      return fn({ query: vi.fn().mockResolvedValue({ rows: [], rowCount: 0 }) });
    });

    const res = await request(app)
      .patch("/me/restrictions")
      .set("Authorization", "Bearer tok")
      .send({ restrictions: ["vegan"], cuisineBlocklist: [] });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
  });

  it("Wave 2 (A5/A6): a restriction write enqueues a user revalidation", async () => {
    const revalidateSpy = vi.fn();
    const revalidateApp = makeApp({ dispatchRevalidate: revalidateSpy });
    mockQuery.mockResolvedValue({ rows: [{ user_id: 5 }], rowCount: 1 });
    mockWithTransaction.mockImplementation(async (fn: (c: unknown) => Promise<unknown>) => {
      return fn({ query: vi.fn().mockResolvedValue({ rows: [], rowCount: 0 }) });
    });

    const res = await request(revalidateApp)
      .patch("/me/restrictions")
      .set("Authorization", "Bearer tok")
      .send({ restrictions: ["vegan"], cuisineBlocklist: [] });

    expect(res.status).toBe(200);
    expect(revalidateSpy).toHaveBeenCalledWith({ trigger: "user", userId: 5 });
  });

  it("Wave 2 (A5/A6): a 422 (non-array) write never enqueues", async () => {
    const revalidateSpy = vi.fn();
    const revalidateApp = makeApp({ dispatchRevalidate: revalidateSpy });

    const res = await request(revalidateApp)
      .patch("/me/restrictions")
      .set("Authorization", "Bearer tok")
      .send({ restrictions: "vegan" });

    expect(res.status).toBe(422);
    expect(revalidateSpy).not.toHaveBeenCalled();
  });
});

// ── PATCH /me/interests ───────────────────────────────────────────────────────

describe("PATCH /me/interests", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    stubVerify.mockResolvedValue({ uid: "user-1" });
    mockQuery.mockResolvedValue({ rows: [], rowCount: 1 });
  });

  it("returns 422 when interests is not an array", async () => {
    const res = await request(app)
      .patch("/me/interests")
      .set("Authorization", "Bearer tok")
      .send({ interests: "cycling" });

    expect(res.status).toBe(422);
  });

  it("updates interests and returns ok:true", async () => {
    const res = await request(app)
      .patch("/me/interests")
      .set("Authorization", "Bearer tok")
      .send({ interests: ["cycling", "art"] });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
  });
});

// ── GET /me/taste-profile ─────────────────────────────────────────────────────

describe("GET /me/taste-profile", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    stubVerify.mockResolvedValue({ uid: "user-1" });
  });

  it("returns 404 when user is not found", async () => {
    mockQuery.mockResolvedValue({ rows: [], rowCount: 0 });

    const res = await request(app)
      .get("/me/taste-profile")
      .set("Authorization", "Bearer tok");

    expect(res.status).toBe(404);
    expect(res.body.error).toBe("user_not_found");
  });

  it("returns 404 when taste profile row does not exist", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ user_id: 5 }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 });

    const res = await request(app)
      .get("/me/taste-profile")
      .set("Authorization", "Bearer tok");

    expect(res.status).toBe(404);
    expect(res.body.error).toBe("taste_profile_not_found");
  });

  it("returns the taste profile axes when found", async () => {
    const profile = {
      axis_active_calm: 0.5,
      axis_handson_spectator: -0.2,
      axis_novelty_comfort: 0.8,
      axis_heady_sensory: 0.1,
      axis_lively_intimate: -0.5,
      category_vector: {},
      preferred_occasion: null,
      preferred_theme_tags: null,
    };

    mockQuery
      .mockResolvedValueOnce({ rows: [{ user_id: 5 }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [profile], rowCount: 1 });

    const res = await request(app)
      .get("/me/taste-profile")
      .set("Authorization", "Bearer tok");

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ axis_active_calm: 0.5 });
  });
});

// ── PATCH /me/taste-profile ───────────────────────────────────────────────────

describe("PATCH /me/taste-profile", () => {
  const AXES = {
    active_calm: 0.5,
    handson_spectator: -0.5,
    novelty_comfort: 1,
    heady_sensory: 0,
    lively_intimate: -1,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    stubVerify.mockResolvedValue({ uid: "user-1" });
  });

  it("returns 422 when axes are missing or out of range", async () => {
    const res = await request(app)
      .patch("/me/taste-profile")
      .set("Authorization", "Bearer tok")
      .send({ axes: { active_calm: 2 } });

    expect(res.status).toBe(422);
    expect(res.body.error).toBe("validation");
  });

  it("updates only the 5 axis columns and reports ok", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ user_id: 5 }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [], rowCount: 1 });

    const res = await request(app)
      .patch("/me/taste-profile")
      .set("Authorization", "Bearer tok")
      .send({ axes: AXES });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
    const [sql, params] = mockQuery.mock.calls[1]!;
    expect(sql).toMatch(/UPDATE user_taste_profile/);
    expect(sql).not.toMatch(/category_vector|preferred_occasion|preferred_theme_tags/);
    expect(params).toEqual([5, 0.5, -0.5, 1, 0, -1]);
  });

  it("returns 404 when the taste profile row does not exist yet", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ user_id: 5 }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 });

    const res = await request(app)
      .patch("/me/taste-profile")
      .set("Authorization", "Bearer tok")
      .send({ axes: AXES });

    expect(res.status).toBe(404);
    expect(res.body.error).toBe("taste_profile_not_found");
  });
});

// ── GET /browse ───────────────────────────────────────────────────────────────

describe("GET /browse", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    stubVerify.mockResolvedValue({ uid: "user-1" });
    clearBrowseCache(); // ensure each test starts with a fresh venue cache
  });

  it("serves an authed uid without a user row as a guest (IA: public browse)", async () => {
    // user lookup returns nothing → neutral personalisation, then venue queries.
    mockQuery.mockResolvedValue({ rows: [], rowCount: 0 });

    const res = await request(app)
      .get("/browse")
      .set("Authorization", "Bearer tok");

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.results)).toBe(true);
  });

  it("serves anonymous guests without an Authorization header", async () => {
    mockQuery.mockResolvedValue({ rows: [], rowCount: 0 });

    const res = await request(app).get("/browse");

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.results)).toBe(true);
  });

  it("serves /browse/taxonomy to anonymous guests", async () => {
    mockQuery.mockResolvedValue({ rows: [], rowCount: 0 });

    const res = await request(app).get("/browse/taxonomy");

    expect(res.status).toBe(200);
  });

  it("returns 422 for an invalid BrowseQuery (unknown type param)", async () => {
    mockQuery.mockResolvedValue({ rows: [], rowCount: 0 });

    const res = await request(app)
      .get("/browse?type=invalid")
      .set("Authorization", "Bearer tok");

    expect(res.status).toBe(422);
  });

  it("returns a results array with activities and restaurants", async () => {
    mockQuery
      .mockResolvedValueOnce({
        rows: [{ user_id: 5, home_lat: 51.22, home_lng: 4.40 }],
        rowCount: 1,
      })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 })                    // cuisine blocklist
      .mockResolvedValueOnce({ rows: [], rowCount: 0 })                    // history
      .mockResolvedValueOnce({
        rows: [
          { activity_id: 1, name: "Keramiekstudio", lat: 51.21, lng: 4.39, price_tier: 2,
            price_band: "€€", duration_min: 90, indoor_outdoor: "indoor",
            accessibility_flags: [], theme_tags: [], description_nl: null,
            description_en: null, image_blurhash: null, image_urls: null, address: null, venue_key: null },
        ],
        rowCount: 1,
      })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 })                    // restaurants
      .mockResolvedValueOnce({ rows: [], rowCount: 0 });                   // themed

    const res = await request(app)
      .get("/browse")
      .set("Authorization", "Bearer tok");

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.results)).toBe(true);
    // Mystery-safe projection (operator 2026-07-07): venue identity never leaves
    // the server — assert the safe fields and that name is absent.
    expect(res.body.results[0]).toMatchObject({ entityType: "activity", activity_id: 1, price_tier: 2 });
    expect(res.body.results[0]).not.toHaveProperty("name");
  });

  it("filters out activities in the user's recent history", async () => {
    mockQuery
      .mockResolvedValueOnce({
        rows: [{ user_id: 5, home_lat: 51.22, home_lng: 4.40 }],
        rowCount: 1,
      })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 })                    // blocklist
      .mockResolvedValueOnce({
        rows: [{ entity_type: "activity", entity_id: 1 }],                // history: activity 1 seen
        rowCount: 1,
      })
      .mockResolvedValueOnce({
        rows: [
          { activity_id: 1, name: "Keramiekstudio", lat: 51.21, lng: 4.39, price_tier: 2,
            price_band: "€€", duration_min: 90, indoor_outdoor: "indoor",
            accessibility_flags: [], theme_tags: [], description_nl: null,
            description_en: null, image_blurhash: null, image_urls: null, address: null, venue_key: null },
        ],
        rowCount: 1,
      })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 });

    const res = await request(app)
      .get("/browse")
      .set("Authorization", "Bearer tok");

    expect(res.status).toBe(200);
    // Activity 1 was in history → excluded from results
    expect(res.body.results.filter((r: { entityType: string }) => r.entityType === "activity")).toHaveLength(0);
  });

  it("exposes taxon card images (taxonomy block) and the themed image_url", async () => {
    // Anonymous guest → no user/blocklist/history queries. Cache-miss order:
    // activities → restaurants → themed → category images → food-type images.
    mockQuery
      .mockResolvedValueOnce({ rows: [], rowCount: 0 }) // activities
      .mockResolvedValueOnce({ rows: [], rowCount: 0 }) // restaurants
      .mockResolvedValueOnce({
        rows: [
          { theme_id: "7", name: "Halloween", slug: "halloween-2026", price_tier: "themed",
            theme_tags: ["mystery"], image_url: "https://cdn.test/taxa/theme/halloween-2026.jpg" },
        ],
        rowCount: 1,
      })
      .mockResolvedValueOnce({
        rows: [{ key: "adventure", image_url: "https://cdn.test/taxa/category/adventure.jpg" }],
        rowCount: 1,
      })
      .mockResolvedValueOnce({
        rows: [{ key: "italian", image_url: "https://cdn.test/taxa/food-type/italian.jpg" }],
        rowCount: 1,
      });

    const res = await request(app).get("/browse");

    expect(res.status).toBe(200);
    expect(res.body.taxonomy).toEqual({
      categoryImages: { adventure: "https://cdn.test/taxa/category/adventure.jpg" },
      foodTypeImages: { italian: "https://cdn.test/taxa/food-type/italian.jpg" },
    });
    const themed = res.body.results.find((r: { entityType: string }) => r.entityType === "themed");
    expect(themed).toMatchObject({
      theme_id: 7,
      slug: "halloween-2026",
      image_url: "https://cdn.test/taxa/theme/halloween-2026.jpg",
    });
    // Mystery-safety unchanged: no venue identity anywhere in the response.
    expect(JSON.stringify(res.body)).not.toContain("venue_key");
  });
});
