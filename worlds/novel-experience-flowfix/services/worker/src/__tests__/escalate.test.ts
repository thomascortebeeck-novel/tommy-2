/**
 * J5 (spec D5): POST /tasks/escalate — partner-confirm escalation sweep tests.
 * No Postgres, no network — all deps are mocked (same idiom as app.test.ts:
 * dbQuery/dbWithTransaction route on SQL substrings).
 *
 * Covers: auth guard, asOf time control, timeout escalation to candidate #2
 * (token invalidated + candidate exhausted + orchestrate re-contact), booking
 * exhaustion → no_availability + user notification, and idempotent re-runs
 * (fresh token coverage → no-op).
 */
import { describe, it, expect, vi } from "vitest";
import request from "supertest";
import { createApp, type WorkerDeps } from "../app.js";

// ── Mock @novel/db so the module import in app.ts never hits Postgres ─────────
// Stub only the POOL surface — a real getPool() would try to connect. The C1
// repositories are pure (they act on the executor passed in, never the pool),
// so keep the real ones: handlers then exercise the real SQL against the fake
// db injected via WorkerDeps.
vi.mock("@novel/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@novel/db")>()),
  query: vi.fn(),
  withTransaction: vi.fn(),
  closePool: vi.fn(),
}));

// ── Mock @novel/scheduling (Task 7) ────────────────────────────────────────────
vi.mock("@novel/scheduling", () => ({ scheduleMessage: vi.fn() }));

// ── Fixture factory ───────────────────────────────────────────────────────────

interface EscalateFixture {
  /** contacting bookings returned by the sweep query. */
  bookings?: Array<Record<string, unknown>>;
  /** newest unused confirm token (null → none, e.g. consumed by a decline). */
  token?: Record<string, unknown> | null;
  /** per-slot top-candidate state after any exclusion (LATERAL query). */
  slotStates?: Array<Record<string, unknown>>;
  /** eligible candidates seen by the orchestrate re-contact. */
  orchestrateCandidates?: Array<Record<string, unknown>>;
  /** partner-confirm timeout override (default 60s in these tests). */
  timeoutMs?: number;
}

const BOOKING = {
  booking_id: 5,
  user_id: 3,
  date: "2026-08-08",
  start_time_pref: "19:00",
};

function makeEscalateApp(fx: EscalateFixture) {
  const dbCalls: Array<[string, ReadonlyArray<unknown>]> = [];
  const txCalls: Array<[string, ReadonlyArray<unknown>]> = [];

  const dbQuery = vi.fn().mockImplementation(async (sql: string, params?: ReadonlyArray<unknown>) => {
    dbCalls.push([sql, params ?? []]);
    if (sql.includes("FROM bookings") && sql.includes("status = 'contacting'")) {
      return { rows: fx.bookings ?? [BOOKING] };
    }
    if (sql.includes("FROM partner_confirm_tokens") && sql.includes("ORDER BY created_at DESC")) {
      return { rows: fx.token ? [fx.token] : [] };
    }
    if (sql.includes("LEFT JOIN LATERAL")) {
      return { rows: fx.slotStates ?? [] };
    }
    // ── handleOrchestrate reads ──
    if (sql.includes("b.group_size, b.language, b.status, u.first_name")) {
      return {
        rows: [
          {
            ...BOOKING,
            group_size: 2,
            language: "nl",
            status: "contacting",
            first_name: "Test",
          },
        ],
      };
    }
    if (sql.includes("FROM match_candidates") && sql.includes("ORDER BY slot_type, rank ASC")) {
      return { rows: fx.orchestrateCandidates ?? [] };
    }
    if (sql.includes("SELECT slot_id, slot_type FROM booking_slots")) {
      return { rows: [{ slot_id: 51, slot_type: "activity" }] };
    }
    if (sql.includes("SELECT name, partner_id FROM activities")) {
      return { rows: [{ name: "Studio B", partner_id: 2 }] };
    }
    if (sql.includes("SELECT partner_id, webhook_url FROM partners")) {
      return { rows: [{ partner_id: 2, webhook_url: null }] };
    }
    return { rows: [] };
  });

  const dbWithTransaction = vi.fn().mockImplementation(async (fn) => {
    const client = {
      query: vi.fn().mockImplementation(async (sql: string, params?: ReadonlyArray<unknown>) => {
        txCalls.push([sql, params ?? []]);
        if (sql.includes("FOR UPDATE")) return { rows: [{ status: "contacting" }] };
        if (sql.includes("SELECT company_name, whatsapp FROM partners")) {
          return { rows: [{ company_name: "Partner Two", whatsapp: null }] };
        }
        if (sql.includes("INSERT INTO partner_messages") && sql.includes("RETURNING id")) {
          return { rows: [{ id: 900 }] };
        }
        if (sql.includes("count(*)")) return { rows: [{ count: 0 }] };
        return { rows: [] };
      }),
    };
    return fn(client);
  });

  const app = createApp({
    dbQuery: dbQuery as WorkerDeps["dbQuery"],
    dbWithTransaction: dbWithTransaction as WorkerDeps["dbWithTransaction"],
    workerSecret: "test-secret",
    fetchImpl: vi.fn(),
    partnerWebhookSecret: "partner-secret-xxxxxxxxxxxxxxxxx",
    partnerConfirmTimeoutMs: fx.timeoutMs ?? 60_000,
  });
  return { app, dbCalls, txCalls, dbWithTransaction };
}

const post = (app: ReturnType<typeof createApp>, body: object) =>
  request(app).post("/tasks/escalate").set("X-Worker-Token", "test-secret").send(body);

// Token minted at T0; timeout in these fixtures is 60s.
const T0 = "2026-08-07T00:00:00.000Z";
const AFTER_TIMEOUT = "2026-08-07T01:00:00.000Z"; // T0 + 1h ≫ 60s
const BEFORE_TIMEOUT = "2026-08-07T00:00:30.000Z"; // T0 + 30s < 60s

const TIMED_OUT_TOKEN = { id: 71, partner_id: 1, created_at: T0 };

// Slot state after candidate #1 (partner 1) is excluded: candidate #2
// (partner 2) is on top and holds no live token → outreach needed.
const NEXT_CANDIDATE_SLOT = [
  { slot_type: "activity", entity_id: 202, partner_id: 2, has_unused_token: false },
];

// ── Tests ─────────────────────────────────────────────────────────────────────

describe("POST /tasks/escalate — auth guard", () => {
  it("returns 401 without X-Worker-Token", async () => {
    const { app } = makeEscalateApp({ bookings: [] });
    const res = await request(app).post("/tasks/escalate").send({});
    expect(res.status).toBe(401);
  });

  it("returns 422 with a malformed asOf", async () => {
    const { app } = makeEscalateApp({ bookings: [] });
    const res = await post(app, { asOf: "not-a-date" });
    expect(res.status).toBe(422);
  });
});

describe("POST /tasks/escalate — timeout escalation to candidate #2", () => {
  it("invalidates the stale token, exhausts the candidate, and re-contacts via orchestrate", async () => {
    const { app, txCalls } = makeEscalateApp({
      token: TIMED_OUT_TOKEN,
      slotStates: NEXT_CANDIDATE_SLOT,
      orchestrateCandidates: [
        { id: 12, slot_type: "activity", entity_id: 202, score: 0.8, rank: 2 },
      ],
    });

    const res = await post(app, { asOf: AFTER_TIMEOUT });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, processed: 1, escalated: 1, exhausted: 0 });

    // Stale token invalidated (single-use rail).
    const tokenUpdate = txCalls.find(([sql]) => sql.includes("UPDATE partner_confirm_tokens SET used_at"));
    expect(tokenUpdate).toBeDefined();
    expect(tokenUpdate![1]).toContain(71);

    // Candidate #1 marked exhausted with excluded_reason='timeout' for partner 1.
    const candidateUpdate = txCalls.find(([sql]) => sql.includes("UPDATE match_candidates"));
    expect(candidateUpdate).toBeDefined();
    expect(candidateUpdate![0]).toContain("'timeout'");
    expect(candidateUpdate![1]).toEqual([5, 1]);

    // Slot re-pointed at candidate #2.
    const slotUpdate = txCalls.find(([sql]) => sql.includes("UPDATE booking_slots"));
    expect(slotUpdate).toBeDefined();
    expect(slotUpdate![1]).toEqual([202, 5, "activity"]);

    // Orchestrate machinery reused: templated outreach + fresh confirm token.
    const pmInsert = txCalls.find(([sql]) => sql.includes("INSERT INTO partner_messages"));
    expect(pmInsert).toBeDefined();
    // F5: partner outreach is now idempotent (dedupe_key + ON CONFLICT) so a
    // re-orchestrate can't re-send the same partner the same channel.
    expect(pmInsert![0]).toContain("ON CONFLICT (dedupe_key) DO NOTHING");
    expect(pmInsert![0]).not.toContain("NOT EXISTS");
    const newToken = txCalls.find(([sql]) => sql.includes("INSERT INTO partner_confirm_tokens"));
    expect(newToken).toBeDefined();
    expect(newToken![1]).toContain(5); // bookingId
    expect(newToken![1]).toContain(2); // partner #2

    // Booking STAYS in contacting — no status transition on this path.
    expect(txCalls.some(([sql]) => sql.includes("UPDATE bookings SET status"))).toBe(false);
  });

  it("asOf before the timeout → skip (no writes at all)", async () => {
    const { app, txCalls } = makeEscalateApp({
      token: TIMED_OUT_TOKEN,
      // Fresh token still covers the top candidate — nothing needy.
      slotStates: [
        { slot_type: "activity", entity_id: 101, partner_id: 1, has_unused_token: true },
      ],
    });

    const res = await post(app, { asOf: BEFORE_TIMEOUT });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, processed: 1, escalated: 0, exhausted: 0 });
    expect(txCalls).toHaveLength(0);
  });
});

describe("POST /tasks/escalate — exhaustion → no_availability", () => {
  it("transitions contacting → no_availability and enqueues the user notification", async () => {
    const { app, txCalls } = makeEscalateApp({
      token: TIMED_OUT_TOKEN,
      // After exclusion no eligible candidate remains for the slot.
      slotStates: [
        { slot_type: "activity", entity_id: null, partner_id: null, has_unused_token: false },
      ],
    });

    const res = await post(app, { asOf: AFTER_TIMEOUT });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, processed: 1, escalated: 0, exhausted: 1 });

    const statusUpdate = txCalls.find(([sql]) => sql.includes("UPDATE bookings SET status = 'no_availability'"));
    expect(statusUpdate).toBeDefined();

    // User notification enqueued append-only (hard rail §24.2), governed template.
    const waInsert = txCalls.find(([sql]) => sql.includes("INSERT INTO whatsapp_messages"));
    expect(waInsert).toBeDefined();
    expect(waInsert![0]).toContain("booking_no_availability");
    expect(waInsert![0]).toContain("user_booking_declined");
    expect(waInsert![1]).toContain(3); // user_id
  });

  it("declined booking with no unused token and no candidates left also exhausts", async () => {
    // Simulates the API partner-decline path: token consumed, candidate excluded,
    // /tasks/escalate dispatched with the bookingId.
    const { app, txCalls } = makeEscalateApp({
      token: null,
      slotStates: [
        { slot_type: "activity", entity_id: null, partner_id: null, has_unused_token: false },
      ],
    });

    const res = await post(app, { bookingId: 5 });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, processed: 1, exhausted: 1 });
    expect(txCalls.some(([sql]) => sql.includes("UPDATE bookings SET status = 'no_availability'"))).toBe(true);
  });
});

describe("POST /tasks/escalate — decline dispatch path (next candidate exists)", () => {
  it("re-contacts the next candidate when the token was consumed by a decline", async () => {
    const { app, txCalls } = makeEscalateApp({
      token: null, // consumed by POST /partner/confirm partner_decline
      slotStates: NEXT_CANDIDATE_SLOT,
      orchestrateCandidates: [
        { id: 12, slot_type: "activity", entity_id: 202, score: 0.8, rank: 2 },
      ],
    });

    const res = await post(app, { bookingId: 5 });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, processed: 1, escalated: 1, exhausted: 0 });
    expect(txCalls.some(([sql]) => sql.includes("INSERT INTO partner_confirm_tokens"))).toBe(true);
    expect(txCalls.some(([sql]) => sql.includes("INSERT INTO partner_messages"))).toBe(true);
  });
});

describe("POST /tasks/escalate — idempotency", () => {
  it("a fresh unused token (just escalated) means the re-run is a no-op", async () => {
    const { app, txCalls, dbWithTransaction } = makeEscalateApp({
      // Token minted moments ago by the previous escalation run.
      token: { id: 72, partner_id: 2, created_at: AFTER_TIMEOUT },
      slotStates: [
        { slot_type: "activity", entity_id: 202, partner_id: 2, has_unused_token: true },
      ],
    });

    const res = await post(app, { asOf: AFTER_TIMEOUT });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, processed: 1, escalated: 0, exhausted: 0 });
    expect(txCalls).toHaveLength(0);
    expect(dbWithTransaction).not.toHaveBeenCalled();
  });

  it("no-ops entirely when the partner flow is not configured (legacy mode)", async () => {
    const dbQuery = vi.fn().mockResolvedValue({ rows: [] });
    const app = createApp({
      dbQuery: dbQuery as WorkerDeps["dbQuery"],
      dbWithTransaction: vi.fn() as unknown as WorkerDeps["dbWithTransaction"],
      workerSecret: "test-secret",
      fetchImpl: vi.fn(),
      // no partnerWebhookSecret
    });
    const res = await post(app, {});
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, processed: 0, escalated: 0, exhausted: 0 });
    expect(dbQuery).not.toHaveBeenCalled();
  });
});

describe("scheduleMessage wiring — booking_no_availability", () => {
  it("schedules the no-availability notice for the computed future date", async () => {
    const { scheduleMessage } = await import("@novel/scheduling");

    // Same fixture as "POST /tasks/escalate — exhaustion → no_availability"
    // above (exhaustion path, no eligible candidate remains), but with a
    // dedicated local dbWithTransaction mock (copied from makeEscalateApp's
    // idiom) so the whatsapp_messages INSERT ... RETURNING id returns a row
    // — the shared fixture factory returns { rows: [] } for that insert,
    // which is fine for the existing SQL-substring assertions but would
    // leave scheduleMessage's rows[0] guard false here.
    const dbQuery = vi.fn().mockImplementation(async (sql: string) => {
      if (sql.includes("FROM bookings") && sql.includes("status = 'contacting'")) {
        return { rows: [BOOKING] };
      }
      if (sql.includes("FROM partner_confirm_tokens") && sql.includes("ORDER BY created_at DESC")) {
        return { rows: [TIMED_OUT_TOKEN] };
      }
      if (sql.includes("LEFT JOIN LATERAL")) {
        return { rows: [{ slot_type: "activity", entity_id: null, partner_id: null, has_unused_token: false }] };
      }
      return { rows: [] };
    });

    const dbWithTransaction = vi.fn().mockImplementation(async (fn) => {
      const client = {
        query: vi.fn().mockImplementation(async (sql: string) => {
          if (sql.includes("FOR UPDATE")) return { rows: [{ status: "contacting" }] };
          if (sql.includes("count(*)")) return { rows: [{ count: 0 }] };
          if (sql.includes("INSERT INTO whatsapp_messages")) return { rows: [{ id: 950 }] };
          return { rows: [] };
        }),
      };
      return fn(client);
    });

    const app = createApp({
      dbQuery: dbQuery as WorkerDeps["dbQuery"],
      dbWithTransaction: dbWithTransaction as WorkerDeps["dbWithTransaction"],
      workerSecret: "test-secret",
      fetchImpl: vi.fn(),
      partnerWebhookSecret: "partner-secret-xxxxxxxxxxxxxxxxx",
    });

    const res = await post(app, { asOf: AFTER_TIMEOUT });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, processed: 1, escalated: 0, exhausted: 1 });

    expect(scheduleMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        channel: "whatsapp",
        messageId: 950,
        scheduledFor: new Date(`${BOOKING.date} ${BOOKING.start_time_pref}:00+02`),
      })
    );
  });
});
