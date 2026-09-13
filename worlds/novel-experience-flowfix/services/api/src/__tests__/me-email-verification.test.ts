/**
 * GET /me emailVerified flag + enqueue-on-signup, POST /me/email-verified,
 * POST /me/resend-verification (NOVA-316, Task 7).
 *
 * Same DB-mock strategy as me-routes.test.ts / admin-test-tools.test.ts:
 * @novel/db fully mocked, verifyToken injected via a local makeApp() wrapping
 * createApp (the brief's sketch imported a nonexistent `makeApp` from
 * "../app.js" — app.ts only exports `createApp`, so the harness here follows
 * admin-test-tools.test.ts's local-wrapper shape instead).
 *
 * email-verification.ts (enqueueVerificationEmail/syncVerificationStatus) and
 * auth/firebase.ts (getAdminAuth) are mocked so GET /me never makes a real
 * Firebase Admin call or a stray DB query in these unit tests — the route only
 * needs to prove it calls them correctly, not that they work (that's Tasks
 * 4-6's own test suite, lib/__tests__/email-verification.test.ts).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";
import { createApp, type AppDeps } from "../app.js";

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
import { query, withTransaction } from "@novel/db";
const queryMock = query as ReturnType<typeof vi.fn>;
const withTransactionMock = withTransaction as ReturnType<typeof vi.fn>;

/**
 * POST /me/resend-verification runs its user-lookup + rate-limit count +
 * enqueue inside a single withTransaction (NOVA-316 Task 7 fix, TOCTOU race)
 * so the SELECT ... FOR UPDATE below actually serializes concurrent resends.
 * This wires the mocked withTransaction to a fake client whose .query resolves
 * from `results` in call order, and records every [sql, params] pair issued.
 */
function mockTxQueries(...results: Array<{ rows: unknown[]; rowCount: number | null }>) {
  const calls: Array<[string, ReadonlyArray<unknown>]> = [];
  let i = 0;
  withTransactionMock.mockImplementation(async (fn: (c: unknown) => Promise<unknown>) => {
    const client = {
      query: vi.fn().mockImplementation(async (sql: string, params?: ReadonlyArray<unknown>) => {
        calls.push([sql, params ?? []]);
        const result = results[i] ?? { rows: [], rowCount: 0 };
        i += 1;
        return result;
      }),
    };
    return fn(client);
  });
  return calls;
}

const enqueueMock = vi.fn().mockResolvedValue(undefined);
const syncMock = vi.fn().mockResolvedValue(true);
vi.mock("../lib/email-verification.js", () => ({
  enqueueVerificationEmail: (...a: unknown[]) => enqueueMock(...a),
  syncVerificationStatus: (...a: unknown[]) => syncMock(...a),
}));
vi.mock("../auth/firebase.js", () => ({ getAdminAuth: () => ({}) }));

const stubDispatch = vi.fn();

function makeApp(overrides: Partial<AppDeps> = {}) {
  return createApp({
    verifyToken: async () => ({ uid: "uid7", email: "a@b.com", name: "Tom", emailVerified: false }),
    dispatch: stubDispatch,
    adminUids: [],
    ...overrides,
  });
}

// `verified` here is the TOKEN's claim, which requireAuth puts on req.emailVerified.
// It decides only whether the route bothers sending a verification mail (a Google
// signup arrives already verified). It is never the authority on status — GET /me
// reports the users.email_verified_at column, and one test below pins that by making
// the claim disagree with the column.
function appWith(verified: boolean) {
  return makeApp({
    verifyToken: async () => ({
      uid: "uid7",
      email: "a@b.com",
      name: "Tom",
      emailVerified: verified,
    }),
  });
}

beforeEach(() => {
  queryMock.mockReset();
  withTransactionMock.mockReset();
  enqueueMock.mockClear();
  syncMock.mockClear();
});

describe("GET /me emailVerified (NOVA-316)", () => {
  it("reports emailVerified from the DB column, not the token claim", async () => {
    queryMock
      .mockResolvedValueOnce({
        rows: [{ user_id: 7, language: "en", terms_accepted_at: null, is_new: false,
                 email_verified_at: "2026-07-16T10:00:00Z" }],
        rowCount: 1,
      })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 });

    // Token claim says FALSE (stale, as it is for up to an hour after verifying)
    const res = await request(appWith(false)).get("/me").set("Authorization", "Bearer t");
    expect(res.status).toBe(200);
    expect(res.body.emailVerified).toBe(true);
  });

  it("enqueues the verification mail on a real signup", async () => {
    queryMock
      .mockResolvedValueOnce({
        rows: [{ user_id: 7, language: "en", terms_accepted_at: null, is_new: true,
                 email_verified_at: null }],
        rowCount: 1,
      })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 });
    await request(appWith(false)).get("/me").set("Authorization", "Bearer t");
    expect(enqueueMock).toHaveBeenCalledTimes(1);
  });

  it("does NOT enqueue on re-login", async () => {
    queryMock
      .mockResolvedValueOnce({
        rows: [{ user_id: 7, language: "en", terms_accepted_at: null, is_new: false,
                 email_verified_at: null }],
        rowCount: 1,
      })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 });
    await request(appWith(false)).get("/me").set("Authorization", "Bearer t");
    expect(enqueueMock).not.toHaveBeenCalled();
  });

  it("does NOT enqueue for a Google signup that arrives already verified", async () => {
    queryMock
      .mockResolvedValueOnce({
        rows: [{ user_id: 7, language: "en", terms_accepted_at: null, is_new: true,
                 email_verified_at: null }],
        rowCount: 1,
      })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 });
    await request(appWith(true)).get("/me").set("Authorization", "Bearer t");
    expect(enqueueMock).not.toHaveBeenCalled();
  });

  it("still returns 200 when the enqueue throws — email never blocks the funnel", async () => {
    enqueueMock.mockRejectedValueOnce(new Error("identity toolkit 403"));
    queryMock
      .mockResolvedValueOnce({
        rows: [{ user_id: 7, language: "en", terms_accepted_at: null, is_new: true,
                 email_verified_at: null }],
        rowCount: 1,
      })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 });
    const res = await request(appWith(false)).get("/me").set("Authorization", "Bearer t");
    expect(res.status).toBe(200);
  });
});

// Final whole-branch review, Finding 1: the DB mirror never converges when the
// verify link is clicked signed-out (a different browser / the phone's mail
// app). applyActionCode flips Firebase but there is no session for POST
// /me/email-verified to piggyback on, so without this GET /me reconciles the
// stale window itself: claim true + column still null.
describe("GET /me reconciles a stale column against the token claim (NOVA-316 Finding 1)", () => {
  it("claim true + column NULL: calls syncVerificationStatus and reflects its result", async () => {
    syncMock.mockResolvedValueOnce(true);
    queryMock
      .mockResolvedValueOnce({
        rows: [{ user_id: 7, language: "en", terms_accepted_at: null, is_new: false,
                 email_verified_at: null }],
        rowCount: 1,
      })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 });
    const res = await request(appWith(true)).get("/me").set("Authorization", "Bearer t");
    expect(res.status).toBe(200);
    expect(syncMock).toHaveBeenCalledWith(expect.anything(), "uid7");
    expect(res.body.emailVerified).toBe(true);
  });

  it("claim false + column NULL: does NOT call sync (no wasted Admin call)", async () => {
    queryMock
      .mockResolvedValueOnce({
        rows: [{ user_id: 7, language: "en", terms_accepted_at: null, is_new: false,
                 email_verified_at: null }],
        rowCount: 1,
      })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 });
    const res = await request(appWith(false)).get("/me").set("Authorization", "Bearer t");
    expect(res.status).toBe(200);
    expect(syncMock).not.toHaveBeenCalled();
    expect(res.body.emailVerified).toBe(false);
  });

  it("claim true + column already set: does NOT call sync", async () => {
    queryMock
      .mockResolvedValueOnce({
        rows: [{ user_id: 7, language: "en", terms_accepted_at: null, is_new: false,
                 email_verified_at: "2026-07-16T10:00:00Z" }],
        rowCount: 1,
      })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 });
    const res = await request(appWith(true)).get("/me").set("Authorization", "Bearer t");
    expect(res.status).toBe(200);
    expect(syncMock).not.toHaveBeenCalled();
    expect(res.body.emailVerified).toBe(true);
  });

  it("sync throws: GET /me still returns 200", async () => {
    syncMock.mockRejectedValueOnce(new Error("identity toolkit 403"));
    queryMock
      .mockResolvedValueOnce({
        rows: [{ user_id: 7, language: "en", terms_accepted_at: null, is_new: false,
                 email_verified_at: null }],
        rowCount: 1,
      })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 });
    const res = await request(appWith(true)).get("/me").set("Authorization", "Bearer t");
    expect(res.status).toBe(200);
    expect(res.body.emailVerified).toBe(false);
  });
});

describe("POST /me/email-verified (NOVA-316)", () => {
  it("re-reads Firebase and returns the authoritative answer", async () => {
    const res = await request(appWith(false))
      .post("/me/email-verified")
      .set("Authorization", "Bearer t");
    expect(res.status).toBe(200);
    expect(res.body.emailVerified).toBe(true);
    expect(syncMock).toHaveBeenCalledWith(expect.anything(), "uid7");
  });

  // Final whole-branch review, Finding 1 (missing case): syncVerificationStatus
  // returning false (e.g. Firebase itself still reports unverified) must be
  // reflected honestly in the response, not coerced to true.
  it("reports emailVerified: false when syncVerificationStatus returns false", async () => {
    syncMock.mockResolvedValueOnce(false);
    const res = await request(appWith(false))
      .post("/me/email-verified")
      .set("Authorization", "Bearer t");
    expect(res.status).toBe(200);
    expect(res.body.emailVerified).toBe(false);
  });
});

describe("POST /me/resend-verification (NOVA-316)", () => {
  it("enqueues when under the limit", async () => {
    mockTxQueries(
      { rows: [{ user_id: 7, language: "en", email_verified_at: null }], rowCount: 1 },
      { rows: [{ recent: "0", today: "0" }], rowCount: 1 },
    );
    const res = await request(appWith(false))
      .post("/me/resend-verification")
      .set("Authorization", "Bearer t");
    expect(res.status).toBe(202);
    expect(enqueueMock).toHaveBeenCalledTimes(1);
  });

  it("429s inside the 60s window", async () => {
    mockTxQueries(
      { rows: [{ user_id: 7, language: "en", email_verified_at: null }], rowCount: 1 },
      { rows: [{ recent: "1", today: "1" }], rowCount: 1 },
    );
    const res = await request(appWith(false))
      .post("/me/resend-verification")
      .set("Authorization", "Bearer t");
    expect(res.status).toBe(429);
    expect(enqueueMock).not.toHaveBeenCalled();
  });

  it("429s past 5 sends in a day", async () => {
    mockTxQueries(
      { rows: [{ user_id: 7, language: "en", email_verified_at: null }], rowCount: 1 },
      { rows: [{ recent: "0", today: "5" }], rowCount: 1 },
    );
    const res = await request(appWith(false))
      .post("/me/resend-verification")
      .set("Authorization", "Bearer t");
    expect(res.status).toBe(429);
  });

  it("no-ops for an already-verified user", async () => {
    mockTxQueries({
      rows: [{ user_id: 7, language: "en", email_verified_at: "2026-07-16T10:00:00Z" }],
      rowCount: 1,
    });
    const res = await request(appWith(true))
      .post("/me/resend-verification")
      .set("Authorization", "Bearer t");
    expect(res.status).toBe(202);
    expect(enqueueMock).not.toHaveBeenCalled();
  });

  // TOCTOU fix (Task 7 review): the count-then-insert race is closed by
  // locking the user row for the duration of the transaction. Assert the
  // lock is actually taken, not just that behavior looks right under a
  // single sequential request.
  it("locks the user row with SELECT ... FOR UPDATE before counting sends", async () => {
    const calls = mockTxQueries(
      { rows: [{ user_id: 7, language: "en", email_verified_at: null }], rowCount: 1 },
      { rows: [{ recent: "0", today: "0" }], rowCount: 1 },
    );
    const res = await request(appWith(false))
      .post("/me/resend-verification")
      .set("Authorization", "Bearer t");
    expect(res.status).toBe(202);
    const lockCall = calls.find(([sql]) => sql.includes("FROM users"));
    expect(lockCall).toBeDefined();
    expect(lockCall![0]).toContain("FOR UPDATE");
  });
});
