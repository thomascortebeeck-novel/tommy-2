/**
 * One-click unsubscribe route tests (Task 4, marketing-email-core).
 * No live Postgres. @novel/db is fully mocked (same idiom as
 * partner-confirm.test.ts: withTransaction hands a client whose query mock
 * routes on SQL substrings).
 *
 * Covers: GET confirm page, POST with a valid token (form-encoded body AND
 * ?token= query, RFC 8058), consent-log append-once-per-state-change,
 * idempotent repeat POST, and bad/missing token → 400.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";
import { createApp, type AppDeps } from "../app.js";
import { makeUnsubscribeToken } from "../lib/unsubscribe.js";

vi.mock("@novel/db", () => ({
  query: vi.fn(),
  withTransaction: vi.fn(),
  getPool: vi.fn(),
  closePool: vi.fn(),
  fixtures: {},
}));

import { withTransaction } from "@novel/db";
const mockWithTransaction = withTransaction as ReturnType<typeof vi.fn>;

const SECRET = "test-unsubscribe-secret-32bytes";

const stubVerify = vi.fn().mockResolvedValue({ uid: "u1" });
const stubDispatch = vi.fn();

function makeApp(overrides?: Partial<AppDeps>) {
  return createApp({
    verifyToken: stubVerify,
    dispatch: stubDispatch,
    adminUids: [],
    unsubscribeSecret: SECRET,
    ...overrides,
  });
}

const app = makeApp();

/**
 * Routes the transaction client's query() on SQL substrings.
 *   alreadyOptedOut — true → the UPDATE's WHERE guard excludes the row
 *     (already false), so RETURNING is empty and the INSERT must be skipped.
 */
function mockTransaction(opts: { alreadyOptedOut?: boolean } = {}) {
  const txCalls: Array<[string, ReadonlyArray<unknown>]> = [];
  mockWithTransaction.mockImplementationOnce(async (fn: (client: unknown) => Promise<unknown>) => {
    const client = {
      query: vi.fn().mockImplementation(async (sql: string, params?: ReadonlyArray<unknown>) => {
        txCalls.push([sql, params ?? []]);
        if (sql.includes("UPDATE users") && sql.includes("marketing_opt_in")) {
          return { rows: opts.alreadyOptedOut ? [] : [{ user_id: params?.[0] }] };
        }
        return { rows: [] };
      }),
    };
    return fn(client);
  });
  return txCalls;
}

describe("GET /unsubscribe", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns 200 HTML with a form when a token is present", async () => {
    const token = makeUnsubscribeToken(1, SECRET);
    const res = await request(app).get("/unsubscribe").query({ token });
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toMatch(/html/);
    expect(res.text).toContain("<form");
    // Never touches the DB — GET must not change state.
    expect(mockWithTransaction).not.toHaveBeenCalled();
  });

  it("returns 400 when token is missing", async () => {
    const res = await request(app).get("/unsubscribe");
    expect(res.status).toBe(400);
  });

  it("nl is the default language; ?lang=en switches copy", async () => {
    const token = makeUnsubscribeToken(1, SECRET);
    const nl = await request(app).get("/unsubscribe").query({ token });
    const en = await request(app).get("/unsubscribe").query({ token, lang: "en" });
    expect(nl.text).not.toBe(en.text);
    expect(en.text.toLowerCase()).toContain("unsubscribe");
  });

  it("confirm page has no em/en dashes and no raw YYYY-MM-DD", () => {
    // Static copy check — no request needed, but keeps the voice rule
    // co-located with the other unsubscribe-page assertions.
    const token = makeUnsubscribeToken(1, SECRET);
    return request(app)
      .get("/unsubscribe")
      .query({ token })
      .then((res) => {
        expect(res.text).not.toMatch(/[—–]/);
        expect(res.text).not.toMatch(/\d{4}-\d{2}-\d{2}/);
      });
  });

  it("overrides the global CSP so the form can POST and inline styles render", async () => {
    // app.ts sets `form-action 'none'` + no style-src globally (JSON-only
    // API lockdown) — that would block this page's whole purpose in a real
    // browser. supertest doesn't enforce CSP, so assert the header itself.
    const token = makeUnsubscribeToken(1, SECRET);
    const res = await request(app).get("/unsubscribe").query({ token });
    const csp = res.headers["content-security-policy"];
    expect(csp).toContain("form-action 'self'");
    expect(csp).toContain("style-src 'unsafe-inline'");
  });

  it("XSS regression: a script-injecting token is escaped, never reflected raw", async () => {
    const evil = 'u.1."><script>alert(1)</script>';
    const res = await request(app).get("/unsubscribe").query({ token: evil });
    expect(res.status).toBe(200);
    expect(res.text).not.toContain("<script>");
    // The escaped form is what lands in the hidden input's value attribute.
    expect(res.text).toContain("&lt;script&gt;");
  });
});

describe("POST /unsubscribe — valid token", () => {
  beforeEach(() => vi.clearAllMocks());

  it("form-encoded token flips marketing_opt_in false and appends one consent-log row", async () => {
    const token = makeUnsubscribeToken(7, SECRET);
    const txCalls = mockTransaction();

    const res = await request(app).post("/unsubscribe").type("form").send({ token });

    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toMatch(/html/);
    expect(mockWithTransaction).toHaveBeenCalledTimes(1);

    const update = txCalls.find(([sql]) => sql.includes("UPDATE users"));
    expect(update).toBeDefined();
    expect(update![0]).toContain("marketing_opt_in = false");
    expect(update![0]).toContain("marketing_opt_in_at = now()");
    expect(update![1]).toEqual([7]);

    const inserts = txCalls.filter(([sql]) => sql.includes("INSERT INTO user_consent_log"));
    expect(inserts).toHaveLength(1);
    expect(inserts[0]![0]).toContain("kind");
    // Audit rows must carry their own change_source — falling back to the
    // schema default ('signup') would mislabel an unsubscribe event.
    expect(inserts[0]![0]).toContain("change_source");
    expect(inserts[0]![0]).toContain("'unsubscribe'");
    expect(inserts[0]![1]).toEqual([7]);
  });

  it("?token= query param satisfies RFC 8058 one-click POST (no body)", async () => {
    const token = makeUnsubscribeToken(9, SECRET);
    mockTransaction();

    const res = await request(app).post("/unsubscribe").query({ token });
    expect(res.status).toBe(200);
    expect(mockWithTransaction).toHaveBeenCalledTimes(1);
  });

  it("repeat POST (already opted out) is a 200 idempotent no-op: no second consent-log row", async () => {
    const token = makeUnsubscribeToken(8, SECRET);
    const txCalls = mockTransaction({ alreadyOptedOut: true });

    const res = await request(app).post("/unsubscribe").type("form").send({ token });

    expect(res.status).toBe(200);
    const inserts = txCalls.filter(([sql]) => sql.includes("INSERT INTO user_consent_log"));
    expect(inserts).toHaveLength(0);
  });

  it("done page has no em/en dashes and no raw YYYY-MM-DD", async () => {
    const token = makeUnsubscribeToken(20, SECRET);
    mockTransaction();
    const res = await request(app).post("/unsubscribe").type("form").send({ token });
    expect(res.text).not.toMatch(/[—–]/);
    expect(res.text).not.toMatch(/\d{4}-\d{2}-\d{2}/);
  });
});

describe("POST /unsubscribe — bad token", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns 400 for a missing token", async () => {
    const res = await request(app).post("/unsubscribe").type("form").send({});
    expect(res.status).toBe(400);
    expect(mockWithTransaction).not.toHaveBeenCalled();
  });

  it("returns 400 for a tampered token", async () => {
    const token = makeUnsubscribeToken(3, SECRET);
    const tampered = token.slice(0, -4) + "0000";
    const res = await request(app).post("/unsubscribe").type("form").send({ token: tampered });
    expect(res.status).toBe(400);
    expect(mockWithTransaction).not.toHaveBeenCalled();
  });

  it("returns 400 for a token signed with the wrong secret", async () => {
    const token = makeUnsubscribeToken(3, "wrong-secret-entirely-different");
    const res = await request(app).post("/unsubscribe").type("form").send({ token });
    expect(res.status).toBe(400);
  });
});

describe("POST /unsubscribe — secret not configured", () => {
  beforeEach(() => vi.clearAllMocks());

  it("returns 503 when unsubscribeSecret is unset", async () => {
    const unconfiguredApp = makeApp({ unsubscribeSecret: undefined });
    const token = makeUnsubscribeToken(3, SECRET);
    const res = await request(unconfiguredApp).post("/unsubscribe").type("form").send({ token });
    expect(res.status).toBe(503);
  });
});
