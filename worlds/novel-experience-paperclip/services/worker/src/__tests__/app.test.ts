/**
 * Express app integration tests.
 * No Postgres, no network — all deps are mocked.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";
import { createApp, type WorkerDeps } from "../app.js";
import { clearForecastCache } from "../matching/weather.js";

// The forecast cache is module-level; reset it so weather-dependent flows
// (match, contingency) don't leak cached forecasts across tests (NOVA-17).
beforeEach(() => clearForecastCache());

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

// ── Helpers ──────────────────────────────────────────────────────────────────

function makeNullDbQuery(): WorkerDeps["dbQuery"] {
  return vi.fn().mockResolvedValue({ rows: [] });
}

function makeNullDbTx(): WorkerDeps["dbWithTransaction"] {
  return vi.fn().mockImplementation(async (fn) => {
    const client = {
      query: vi.fn().mockResolvedValue({ rows: [] }),
    };
    return fn(client);
  });
}

function makeApp(overrides: Partial<WorkerDeps> = {}) {
  return createApp({
    dbQuery: makeNullDbQuery(),
    dbWithTransaction: makeNullDbTx(),
    workerSecret: "test-secret",
    fetchImpl: vi.fn(),
    ...overrides,
  });
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe("GET /healthz", () => {
  it("returns 200 with service:worker — no auth needed", async () => {
    const app = makeApp();
    const res = await request(app).get("/healthz");
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, service: "worker" });
  });
});

describe("POST /tasks/match — auth guard", () => {
  it("returns 401 without X-Worker-Token", async () => {
    const app = makeApp();
    const res = await request(app).post("/tasks/match").send({ bookingId: 1 });
    expect(res.status).toBe(401);
  });

  it("returns 401 with wrong token", async () => {
    const app = makeApp();
    const res = await request(app)
      .post("/tasks/match")
      .set("X-Worker-Token", "wrong")
      .send({ bookingId: 1 });
    expect(res.status).toBe(401);
  });

  it("returns 422 with invalid body (missing bookingId)", async () => {
    const app = makeApp();
    const res = await request(app)
      .post("/tasks/match")
      .set("X-Worker-Token", "test-secret")
      .send({});
    expect(res.status).toBe(422);
  });
});

describe("POST /tasks/orchestrate — auth guard", () => {
  it("returns 401 without X-Worker-Token", async () => {
    const app = makeApp();
    const res = await request(app).post("/tasks/orchestrate").send({ bookingId: 1 });
    expect(res.status).toBe(401);
  });

  it("returns 401 with wrong token", async () => {
    const app = makeApp();
    const res = await request(app)
      .post("/tasks/orchestrate")
      .set("X-Worker-Token", "bad-token")
      .send({ bookingId: 1 });
    expect(res.status).toBe(401);
  });
});

describe("POST /tasks/dayof — auth guard", () => {
  it("returns 401 without X-Worker-Token", async () => {
    const app = makeApp();
    const res = await request(app).post("/tasks/dayof").send({});
    expect(res.status).toBe(401);
  });

  it("returns 422 with a malformed asOf", async () => {
    const app = makeApp();
    const res = await request(app)
      .post("/tasks/dayof")
      .set("X-Worker-Token", "test-secret")
      .send({ asOf: "not-a-date" });
    expect(res.status).toBe(422);
  });

  it("returns an empty summary when no bookings are due", async () => {
    const app = makeApp();
    const res = await request(app)
      .post("/tasks/dayof")
      .set("X-Worker-Token", "test-secret")
      .send({});
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, processed: 0, refunds: 0 });
  });
});

describe("POST /tasks/dayof — no-show auto-refund is idempotent", () => {
  // One unconfirmed ('contacting') booking past its 24h deadline, with a prior
  // service-fee charge on the ledger. asOf sits after the deadline (2026-07-02
  // 18:00Z) but before start (2026-07-03 18:00Z), so it qualifies for refund+cancel.
  const ASOF = "2026-07-03T00:00:00.000Z";

  function makeDayOfApp(insertReturnsRow: boolean) {
    const dbQuery = vi.fn().mockImplementation(async (sql: string) => {
      if (sql.includes("FROM bookings") && sql.includes("status IN")) {
        return {
          rows: [
            {
              booking_id: 7,
              user_id: 3,
              date: "2026-07-03",
              start_time_pref: "20:00",
              status: "contacting",
            },
          ],
        };
      }
      return { rows: [] };
    });

    const insertCalls: string[] = [];
    const updateCalls: string[] = [];
    const dbWithTransaction = vi.fn().mockImplementation(async (fn) => {
      const client = {
        query: vi.fn().mockImplementation(async (sql: string) => {
          if (sql.includes("FOR UPDATE")) return { rows: [{ status: "contacting" }] };
          if (sql.includes("FROM billing_ledger")) {
            return { rows: [{ type: "charge", amount_eur: "4.99" }] };
          }
          if (sql.includes("INSERT INTO billing_ledger")) {
            insertCalls.push(sql);
            // First run inserts (RETURNING id); a re-run hits ON CONFLICT → no rows.
            return { rows: insertReturnsRow ? [{ id: 99 }] : [] };
          }
          if (sql.includes("UPDATE bookings")) {
            updateCalls.push(sql);
            return { rows: [] };
          }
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
    });
    return { app, insertCalls, updateCalls };
  }

  it("first run: appends a refund (ON CONFLICT-guarded) and cancels the booking", async () => {
    const { app, insertCalls, updateCalls } = makeDayOfApp(true);
    const res = await request(app)
      .post("/tasks/dayof")
      .set("X-Worker-Token", "test-secret")
      .send({ asOf: ASOF });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, processed: 1, refunds: 1 });
    expect(insertCalls).toHaveLength(1);
    expect(insertCalls[0]).toMatch(/ON CONFLICT \(provider_ref\) DO NOTHING/);
    // booking moved to cancelled
    expect(updateCalls.some((s) => s.includes("'cancelled'"))).toBe(true);
  });

  it("re-run: ON CONFLICT no-op → no new refund counted (idempotent)", async () => {
    const { app, insertCalls } = makeDayOfApp(false);
    const res = await request(app)
      .post("/tasks/dayof")
      .set("X-Worker-Token", "test-secret")
      .send({ asOf: ASOF });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, processed: 1, refunds: 0 });
    // The INSERT is still attempted, but its provider_ref collides → no row returned.
    expect(insertCalls).toHaveLength(1);
  });
});

describe("POST /tasks/dayof — day-of WhatsApp sequence scheduling (NOVA-3871 + J6)", () => {
  // asOf = 2026-07-03T10:00:00Z (10:00 UTC, same day as booking date "2026-07-03").
  // Booking is in 'confirmed' state; experience hasn't started yet (start = 18:00 UTC).
  // whatsapp_enabled = true → the plan-derived sequence steps should be enqueued.
  const BOOKING_DATE = "2026-07-03";
  const ASOF = `${BOOKING_DATE}T10:00:00.000Z`;

  type SlotRow = {
    slot_type: string;
    confirmed_time: string | null;
    name: string | null;
    address: string | null;
    duration_min: number | null;
    fun_fact: string | null;
  };

  const DEFAULT_SLOTS: SlotRow[] = [
    { slot_type: "activity", confirmed_time: null, name: "Keramiekstudio", address: "Nationalestraat 5, Antwerp", duration_min: 90, fun_fact: "Dit pand stamt uit 1897." },
    { slot_type: "restaurant", confirmed_time: null, name: "Brasserie Antwerpen", address: "Groenplaats 1, Antwerp", duration_min: null, fun_fact: null },
  ];

  function makeSeqApp(opts: {
    alreadyScheduled?: string[];
    whatsappEnabled?: boolean;
    slots?: SlotRow[];
    dayofPlan?: unknown;
    dayofOffsets?: WorkerDeps["dayofOffsets"];
    /** Flows v2: when set, the booking has an active day-of flow with these nodes. */
    flowNodes?: Record<string, unknown>[];
    /** Flows v2: game candidates (DB-shaped rows) the matcher may pick from. */
    gameCandidates?: Record<string, unknown>[];
    /** Flows v2: booking user has no phone (game slots must skip). */
    noPhone?: boolean;
    /** Flows v2: newest active version returned for a pinned family lookup. */
    pinnedFlowRow?: { id: string; family_id: string };
    /** Flows v2: game families this user has already played. */
    playedFamilies?: string[];
    /** Audience axis: the booking's audience_type column (null = legacy row). */
    audienceType?: string | null;
  } = {}) {
    const { alreadyScheduled = [], whatsappEnabled = true, slots = DEFAULT_SLOTS, dayofPlan = null } = opts;
    const insertedSteps: string[] = [];
    const insertedBodies = new Map<string, string>();
    const insertedTimes = new Map<string, string>();
    const insertedMedia = new Map<string, [unknown, unknown]>();
    const gameSlotPicks: unknown[][] = [];
    /** Every day-of flow-selection query (SQL + params), for order assertions. */
    const flowSelects: Array<{ sql: string; params: unknown[] }> = [];

    const dbQuery = vi.fn().mockImplementation(async (sql: string, params?: unknown[]) => {
      // Booking sweep query
      if (sql.includes("FROM bookings") && sql.includes("status IN")) {
        return {
          rows: [{
            booking_id: 42,
            user_id: 7,
            date: BOOKING_DATE,
            start_time_pref: "20:00",
            status: "confirmed",
            language: "nl",
            dayof_plan: dayofPlan,
            theme_id: null,
            audience_type: opts.audienceType ?? null,
            first_name: "Sam",
            phone: opts.noPhone ? null : "+32470000001",
          }],
        };
      }
      // Flows v2 game-slot resolution queries
      if (sql.includes("INSERT INTO game_slot_picks")) {
        gameSlotPicks.push(params ?? []);
        return { rows: [] };
      }
      if (sql.includes("FROM game_slot_picks")) return { rows: [] };
      if (sql.includes("user_taste_profile")) {
        return { rows: [{ axis_active_calm: 0, axis_handson_spectator: 0, axis_novelty_comfort: 0, axis_heady_sensory: 0, axis_lively_intimate: 0 }] };
      }
      if (sql.includes("DISTINCT f.family_id")) {
        return { rows: (opts.playedFamilies ?? []).map((f) => ({ family_id: f })) };
      }
      if (sql.includes("JOIN game_profiles")) return { rows: opts.gameCandidates ?? [] };
      // Pinned slot: newest active version of the admin-chosen game family.
      if (sql.includes("family_id = $1") && sql.includes("kind = 'game'")) {
        return { rows: opts.pinnedFlowRow ? [opts.pinnedFlowRow] : [] };
      }
      if (sql.includes("INSERT INTO whatsapp_messages")) return { rows: [] };
      // Venue data for sequence params
      if (sql.includes("FROM booking_slots") && sql.includes("LEFT JOIN activities")) {
        return { rows: slots };
      }
      // Channel prefs
      if (sql.includes("user_channel_prefs")) {
        return { rows: [{ whatsapp_enabled: whatsappEnabled }] };
      }
      // Flows v2: active day-of flow lookup + its nodes
      if (sql.includes("FROM whatsapp_flows")) {
        flowSelects.push({ sql, params: params ?? [] });
        return {
          rows: opts.flowNodes
            ? [{ id: "f10a0000-0000-4000-8000-000000000001", family_id: "fa111100-0000-4000-8000-000000000001" }]
            : [],
        };
      }
      if (sql.includes("FROM whatsapp_flow_nodes")) {
        return { rows: opts.flowNodes ?? [] };
      }
      return { rows: [] };
    });

    const dbWithTransaction = vi.fn().mockImplementation(async (fn) => {
      const client = {
        query: vi.fn().mockImplementation(async (sql: string, params?: unknown[]) => {
          if (sql.includes("FOR UPDATE")) return { rows: [{ status: "confirmed" }] };
          if (sql.includes("FROM billing_ledger")) return { rows: [] };
          // Per-booking step-key preload (replaced the per-step count checks).
          if (sql.includes("SELECT step_key FROM whatsapp_messages")) {
            return { rows: alreadyScheduled.map((k) => ({ step_key: k })) };
          }
          if (sql.includes("count(*)") && sql.includes("step_key")) {
            const stepKey = params?.[1] as string | undefined;
            // Return count=1 if this step was already scheduled
            const count = stepKey && alreadyScheduled.includes(stepKey) ? 1 : 0;
            return { rows: [{ count }] };
          }
          if (sql.includes("INSERT INTO whatsapp_messages") && params) {
            const stepKey = params[2] as string;
            insertedSteps.push(stepKey);
            insertedBodies.set(stepKey, params[3] as string);
            insertedTimes.set(stepKey, params[5] as string);
            insertedMedia.set(stepKey, [params[6] ?? null, params[7] ?? null]);
            return { rows: [] };
          }
          if (sql.includes("INSERT INTO whatsapp_flow_state")) return { rows: [{ id: "st-1" }] };
          if (sql.includes("UPDATE bookings")) return { rows: [] };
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
      ...(opts.dayofOffsets ? { dayofOffsets: opts.dayofOffsets } : {}),
    });
    return { app, insertedSteps, insertedBodies, insertedTimes, insertedMedia, gameSlotPicks, flowSelects };
  }

  // ── Audience axis (operator 2026-07-22): selection-order contract ─────────
  // The single SELECT must (a) only consider the booking's audience + the
  // couple fallback, (b) rank theme above custom, exact audience above
  // fallback. These assertions pin the clauses so a refactor can't silently
  // reorder dispatch preference.
  it("flow selection prefers exact audience with couple fallback, theme before custom", async () => {
    const { app, flowSelects } = makeSeqApp({ audienceType: "friends" });
    const res = await request(app)
      .post("/tasks/dayof")
      .set("X-Worker-Token", "test-secret")
      .send({ asOf: ASOF });

    expect(res.status).toBe(200);
    expect(flowSelects).toHaveLength(1);
    const flat = flowSelects[0]!.sql.replace(/\s+/g, " ");
    expect(flat).toContain("audience_type IN ($3, 'couple')");
    expect(flat).toContain("ORDER BY (kind = 'dayof_theme') DESC, (audience_type = $3) DESC");
    expect(flowSelects[0]!.params[2]).toBe("friends");
  });

  it("legacy bookings (NULL audience_type) select flows as couple", async () => {
    const { app, flowSelects } = makeSeqApp();
    const res = await request(app)
      .post("/tasks/dayof")
      .set("X-Worker-Token", "test-secret")
      .send({ asOf: ASOF });

    expect(res.status).toBe(200);
    expect(flowSelects).toHaveLength(1);
    expect(flowSelects[0]!.params[2]).toBe("couple");
  });

  it("enqueues the default-plan sequence (reveal, fact, handover, game offer) in order", async () => {
    const { app, insertedSteps } = makeSeqApp();
    const res = await request(app)
      .post("/tasks/dayof")
      .set("X-Worker-Token", "test-secret")
      .send({ asOf: ASOF });

    expect(res.status).toBe(200);
    expect(res.body.sequenceMessages).toBe(4);
    expect(insertedSteps).toEqual([
      "day_of_reveal",
      "dayof_fact_leg1_1",
      "dayof_post_activity",
      "dayof_dinner_game_offer",
    ]);
  });

  it("skips already-scheduled steps (idempotent re-run)", async () => {
    const { app, insertedSteps } = makeSeqApp({
      alreadyScheduled: ["day_of_reveal", "dayof_post_activity"],
    });
    const res = await request(app)
      .post("/tasks/dayof")
      .set("X-Worker-Token", "test-secret")
      .send({ asOf: ASOF });

    expect(res.status).toBe(200);
    expect(res.body.sequenceMessages).toBe(2); // default fact + game offer are new
    expect(insertedSteps).toEqual(["dayof_fact_leg1_1", "dayof_dinner_game_offer"]);
  });

  it("enqueues the full sequence even when whatsapp_enabled is false (day-of is transactional — operator 2026-07-23)", async () => {
    const { app, insertedSteps } = makeSeqApp({ whatsappEnabled: false });
    const res = await request(app)
      .post("/tasks/dayof")
      .set("X-Worker-Token", "test-secret")
      .send({ asOf: ASOF });

    expect(res.status).toBe(200);
    expect(res.body.sequenceMessages).toBe(4);
    expect(insertedSteps).toEqual([
      "day_of_reveal",
      "dayof_fact_leg1_1",
      "dayof_post_activity",
      "dayof_dinner_game_offer",
    ]);
  });

  it("skips sequence for a booking whose date is not today", async () => {
    // asOf is 2026-07-04 but booking date is 2026-07-03 → different date → skip
    const { app, insertedSteps } = makeSeqApp();
    const res = await request(app)
      .post("/tasks/dayof")
      .set("X-Worker-Token", "test-secret")
      .send({ asOf: "2026-07-04T10:00:00.000Z" });

    expect(res.status).toBe(200);
    expect(res.body.sequenceMessages).toBe(0);
    expect(insertedSteps).toHaveLength(0);
  });

  // ── J6 (spec D7): leg ordering from booking_slots.confirmed_time ──────────
  it("restaurant-first: reveal carries restaurant directions; handover points to the activity", async () => {
    const { app, insertedSteps, insertedBodies } = makeSeqApp({
      slots: [
        { slot_type: "activity", confirmed_time: "2026-07-03T18:30:00.000Z", name: "Keramiekstudio", address: "Nationalestraat 5, Antwerp", duration_min: 90, fun_fact: null },
        { slot_type: "restaurant", confirmed_time: "2026-07-03T16:30:00.000Z", name: "Brasserie Antwerpen", address: "Groenplaats 1, Antwerp", duration_min: null, fun_fact: "De Groenplaats was ooit een kerkhof." },
      ],
    });
    const res = await request(app)
      .post("/tasks/dayof")
      .set("X-Worker-Token", "test-secret")
      .send({ asOf: ASOF });

    expect(res.status).toBe(200);
    expect(insertedSteps).toEqual([
      "day_of_reveal",
      "dayof_fact_leg1_1",
      "dayof_post_activity",
      "dayof_dinner_game_offer",
    ]);
    // Restaurant directions FIRST — the reveal names the restaurant + its address.
    expect(insertedBodies.get("day_of_reveal")).toContain("Eerste stop: Brasserie Antwerpen");
    expect(insertedBodies.get("day_of_reveal")).toContain("Groenplaats 1, Antwerp");
    // Second handover directs to THAT leg's venue: the activity.
    expect(insertedBodies.get("dayof_post_activity")).toContain("Volgende stop: Keramiekstudio");
    expect(insertedBodies.get("dayof_post_activity")).toContain("Dat was het diner.");
    // Default fact comes from the first leg's (restaurant's) fun_fact.
    expect(insertedBodies.get("dayof_fact_leg1_1")).toContain("De Groenplaats was ooit een kerkhof.");
  });

  it("activity-first stays unchanged (activity directions first, restaurant handover)", async () => {
    const { app, insertedBodies, insertedTimes } = makeSeqApp();
    await request(app)
      .post("/tasks/dayof")
      .set("X-Worker-Token", "test-secret")
      .send({ asOf: ASOF });

    expect(insertedBodies.get("day_of_reveal")).toContain("Eerste stop: Keramiekstudio");
    expect(insertedBodies.get("dayof_post_activity")).toContain("Volgende stop: Brasserie Antwerpen");
    expect(insertedBodies.get("dayof_post_activity")).toContain("Dat was de activiteit.");
    // Legacy instants preserved: reveal 09:00+02, handover 21:45+02, game offer 22:05+02.
    expect(insertedTimes.get("day_of_reveal")).toBe("2026-07-03T07:00:00.000Z");
    expect(insertedTimes.get("dayof_post_activity")).toBe("2026-07-03T19:45:00.000Z");
    expect(insertedTimes.get("dayof_dinner_game_offer")).toBe("2026-07-03T20:05:00.000Z");
  });

  // ── J6 (spec D7): admin-set dayof_plan varies the sequence ────────────────
  it("custom plan: 2 facts before leg 1 + game offer after leg 2, expected keys and spacing", async () => {
    const { app, insertedSteps, insertedTimes } = makeSeqApp({
      slots: [
        { slot_type: "activity", confirmed_time: null, name: "Keramiekstudio", address: null, duration_min: 90, fun_fact: "Fact one.\nFact two.\nFact three." },
        { slot_type: "restaurant", confirmed_time: null, name: "Brasserie Antwerpen", address: null, duration_min: null, fun_fact: null },
      ],
      dayofPlan: {
        legs: [
          { beforeFacts: 2, afterGameOffer: false },
          { beforeFacts: 0, afterGameOffer: true },
        ],
      },
    });
    const res = await request(app)
      .post("/tasks/dayof")
      .set("X-Worker-Token", "test-secret")
      .send({ asOf: ASOF });

    expect(res.status).toBe(200);
    expect(res.body.sequenceMessages).toBe(5);
    expect(insertedSteps).toEqual([
      "day_of_reveal",
      "dayof_fact_leg1_1",
      "dayof_fact_leg1_2",
      "dayof_post_activity",
      "dayof_dinner_game_offer_leg2",
    ]);
    // Facts spaced by the prod interstitial gap (10 min) after the reveal.
    const t = (k: string) => new Date(insertedTimes.get(k)!).getTime();
    expect(t("dayof_fact_leg1_1") - t("day_of_reveal")).toBe(10 * 60_000);
    expect(t("dayof_fact_leg1_2") - t("dayof_fact_leg1_1")).toBe(10 * 60_000);
    // Game offer lands after leg 2 ends: 19:45Z (leg-2 start) + 90min + 20min.
    expect(insertedTimes.get("dayof_dinner_game_offer_leg2")).toBe("2026-07-03T21:35:00.000Z");
  });

  it("interstitials are capped at 3 per position even for an over-eager stored plan", async () => {
    const { app, insertedSteps } = makeSeqApp({
      slots: [
        { slot_type: "activity", confirmed_time: null, name: "Keramiekstudio", address: null, duration_min: 90, fun_fact: "a\nb\nc\nd\ne" },
        { slot_type: "restaurant", confirmed_time: null, name: "Brasserie Antwerpen", address: null, duration_min: null, fun_fact: null },
      ],
      // Invalid per the Zod schema (beforeFacts > 3) → safeParse fails → the
      // handler falls back to the DEFAULT plan (1 fact), never an uncapped one.
      dayofPlan: { legs: [{ beforeFacts: 99, afterGameOffer: false }] },
    });
    await request(app)
      .post("/tasks/dayof")
      .set("X-Worker-Token", "test-secret")
      .send({ asOf: ASOF });

    const facts = insertedSteps.filter((k) => k.startsWith("dayof_fact_"));
    expect(facts.length).toBeLessThanOrEqual(3);
  });

  // ── J6 (spec D8 hook): compressible offsets ───────────────────────────────
  it("compressed offsets flag squeezes scheduled_for spacing to seconds", async () => {
    const { COMPRESSED_DAYOF_OFFSETS } = await import("../dayof/offsets.js");
    const { app, insertedTimes } = makeSeqApp({ dayofOffsets: COMPRESSED_DAYOF_OFFSETS });
    const res = await request(app)
      .post("/tasks/dayof")
      .set("X-Worker-Token", "test-secret")
      .send({ asOf: ASOF });

    expect(res.status).toBe(200);
    const t = (k: string) => new Date(insertedTimes.get(k)!).getTime();
    // fact 2s after reveal; game offer 5s after the handover-fallback seating.
    expect(t("dayof_fact_leg1_1") - t("day_of_reveal")).toBe(2_000);
    expect(t("dayof_dinner_game_offer") - t("dayof_post_activity")).toBe(5_000);
    // handover = leg-1 start (18:00Z) + real duration_min (90) + 10s transit.
    expect(insertedTimes.get("dayof_post_activity")).toBe("2026-07-03T19:30:10.000Z");
  });

  // ── Flows v2 (2026-07-09): an active day-of flow supersedes the legacy builder ──
  const NODE_A = "aaaa0000-0000-4000-8000-000000000001";
  const NODE_B = "aaaa0000-0000-4000-8000-000000000002";
  const NODE_C = "aaaa0000-0000-4000-8000-000000000003";
  const FAMILY = "fa111100-0000-4000-8000-000000000001";
  const flowNode = (over: Record<string, unknown>): Record<string, unknown> => ({
    id: NODE_A,
    step_order: 1,
    type: "message",
    segment: "reveal",
    offset_min: 0,
    content_nl: "Hallo",
    content_en: "Hello",
    buttons: null,
    next_rules: null,
    slot_mode: null,
    pinned_flow_family_id: null,
    ...over,
  });

  it("flows v2: materialises flow nodes with interpolated venue params instead of legacy steps", async () => {
    const { app, insertedSteps, insertedBodies } = makeSeqApp({
      flowNodes: [
        flowNode({
          id: NODE_A,
          content_nl: "Vanavond beginnen jullie bij {{first_venue_name}} — {{first_venue_address}} ✨",
        }),
        flowNode({
          id: NODE_B,
          step_order: 2,
          segment: "during_restaurant",
          offset_min: 20,
          content_nl: "Zin in een spelletje tussen de gangen door?",
        }),
      ],
    });
    const res = await request(app)
      .post("/tasks/dayof")
      .set("X-Worker-Token", "test-secret")
      .send({ asOf: ASOF });

    expect(res.status).toBe(200);
    expect(res.body.flowMessages).toBe(2);
    expect(res.body.sequenceMessages).toBe(0);
    expect(insertedSteps).toEqual([`flow:${FAMILY}:${NODE_A}`, `flow:${FAMILY}:${NODE_B}`]);
    // Legacy step keys must be absent — the flow path replaced them.
    expect(insertedSteps.some((k) => k.startsWith("day_of_") || k.startsWith("dayof_"))).toBe(false);
    expect(insertedBodies.get(`flow:${FAMILY}:${NODE_A}`)).toBe(
      "Vanavond beginnen jullie bij Keramiekstudio — Nationalestraat 5, Antwerp ✨",
    );
  });

  it("flows v2: guardrail blocks a node naming the unrevealed restaurant; game_slot nodes wait for Phase 2", async () => {
    const { app, insertedSteps } = makeSeqApp({
      flowNodes: [
        // reveal segment = reveal_step 1 → naming the RESTAURANT leaks venue 2.
        flowNode({ id: NODE_A, content_nl: "Straks eten jullie bij Brasserie Antwerpen!" }),
        flowNode({ id: NODE_B, step_order: 2, segment: "during_restaurant", type: "game_slot", slot_mode: "matched", content_nl: null }),
        flowNode({ id: NODE_C, step_order: 3, segment: "wrap_up", content_nl: "Wat een avond! 🌙" }),
      ],
    });
    const res = await request(app)
      .post("/tasks/dayof")
      .set("X-Worker-Token", "test-secret")
      .send({ asOf: ASOF });

    expect(res.status).toBe(200);
    expect(res.body.guardrailBlocked).toBe(1);
    expect(res.body.flowMessages).toBe(1);
    expect(insertedSteps).toEqual([`flow:${FAMILY}:${NODE_C}`]);
  });

  it("flows v2: restaurant-first booking may name the restaurant at the reveal (leg-order aware guardrail)", async () => {
    const { app, insertedSteps } = makeSeqApp({
      slots: [
        { slot_type: "activity", confirmed_time: "2026-07-03T18:30:00.000Z", name: "Keramiekstudio", address: "Nationalestraat 5, Antwerp", duration_min: 90, fun_fact: null },
        { slot_type: "restaurant", confirmed_time: "2026-07-03T16:30:00.000Z", name: "Brasserie Antwerpen", address: "Groenplaats 1, Antwerp", duration_min: null, fun_fact: null },
      ],
      flowNodes: [
        // First leg is the restaurant: naming it at the reveal is allowed...
        flowNode({ id: NODE_A, content_nl: "Vanavond starten jullie bij Brasserie Antwerpen!" }),
        // ...but the second leg (activity) stays secret until the handover.
        flowNode({ id: NODE_B, step_order: 2, content_nl: "Daarna wacht Keramiekstudio!" }),
      ],
    });
    const res = await request(app)
      .post("/tasks/dayof")
      .set("X-Worker-Token", "test-secret")
      .send({ asOf: ASOF });

    expect(res.status).toBe(200);
    expect(res.body.guardrailBlocked).toBe(1); // only the activity-naming node
    expect(res.body.flowMessages).toBe(1);
    expect(insertedSteps).toEqual([`flow:${FAMILY}:${NODE_A}`]);
  });

  it("flows v2: a due matched game slot starts the picked game and records the pick", async () => {
    const FAMILY_G = "fa222200-0000-4000-8000-000000000001";
    const { app, gameSlotPicks } = makeSeqApp({
      flowNodes: [
        flowNode({ id: NODE_B, step_order: 1, segment: "during_restaurant", type: "game_slot", slot_mode: "matched", content_nl: null, offset_min: 20 }),
      ],
      gameCandidates: [{
        flow_id: "f2000000-0000-4000-8000-000000000001",
        family_id: FAMILY_G,
        axis_active_calm: 0, axis_handson_spectator: 0, axis_novelty_comfort: 0,
        axis_heady_sensory: 0, axis_lively_intimate: 0,
        timing_tags: ["during_restaurant"], priority: 7, game_type: "quiz",
        attached_activity_id: null, attached_restaurant_id: null,
        offered: 0, accepted: 0, completed: 0, total_plays: 0,
        rating_count: 0, rating_mean: null,
      }],
    });
    // 20:30Z — past the slot's anchored time (leg-2 start 19:45Z + 20 min).
    const res = await request(app)
      .post("/tasks/dayof")
      .set("X-Worker-Token", "test-secret")
      .send({ asOf: `${BOOKING_DATE}T20:30:00.000Z` });

    expect(res.status).toBe(200);
    expect(res.body.gameSlotsStarted).toBe(1);
    expect(res.body.gameSlotsSkipped).toBe(0);
    expect(gameSlotPicks).toEqual([[42, NODE_B, FAMILY_G, null]]);
  });

  it("flows v2: a PINNED game slot starts the chosen family's newest version — even when already played", async () => {
    const PINNED_FAM = "fa333300-0000-4000-8000-000000000001";
    const { app, gameSlotPicks } = makeSeqApp({
      flowNodes: [
        flowNode({ id: NODE_B, step_order: 1, segment: "during_restaurant", type: "game_slot", slot_mode: "pinned", pinned_flow_family_id: PINNED_FAM, content_nl: null, offset_min: 20 }),
      ],
      // The admin's explicit choice must bypass the never-played filter.
      playedFamilies: [PINNED_FAM],
      pinnedFlowRow: { id: "f3000000-0000-4000-8000-000000000002", family_id: PINNED_FAM },
      // Matched-mode candidates are irrelevant to a pinned slot.
      gameCandidates: [],
    });
    const res = await request(app)
      .post("/tasks/dayof")
      .set("X-Worker-Token", "test-secret")
      .send({ asOf: `${BOOKING_DATE}T20:30:00.000Z` });

    expect(res.status).toBe(200);
    expect(res.body.gameSlotsStarted).toBe(1);
    expect(res.body.gameSlotsSkipped).toBe(0);
    expect(gameSlotPicks).toEqual([[42, NODE_B, PINNED_FAM, null]]);
  });

  it("flows v2: a pinned slot whose family has NO active version records no_candidate", async () => {
    const PINNED_FAM = "fa333300-0000-4000-8000-000000000001";
    const { app, gameSlotPicks } = makeSeqApp({
      flowNodes: [
        flowNode({ id: NODE_B, step_order: 1, segment: "during_restaurant", type: "game_slot", slot_mode: "pinned", pinned_flow_family_id: PINNED_FAM, content_nl: null, offset_min: 20 }),
      ],
      // no pinnedFlowRow → the family was deactivated since the flow was authored
    });
    const res = await request(app)
      .post("/tasks/dayof")
      .set("X-Worker-Token", "test-secret")
      .send({ asOf: `${BOOKING_DATE}T20:30:00.000Z` });

    expect(res.status).toBe(200);
    expect(res.body.gameSlotsStarted).toBe(0);
    expect(res.body.gameSlotsSkipped).toBe(1);
    expect(gameSlotPicks).toEqual([[42, NODE_B, null, "no_candidate"]]);
  });

  it("flows v2: a due game slot with no eligible candidate records the skip reason", async () => {
    const { app, gameSlotPicks } = makeSeqApp({
      flowNodes: [
        flowNode({ id: NODE_B, step_order: 1, segment: "during_restaurant", type: "game_slot", slot_mode: "matched", content_nl: null, offset_min: 20 }),
      ],
      gameCandidates: [],
    });
    const res = await request(app)
      .post("/tasks/dayof")
      .set("X-Worker-Token", "test-secret")
      .send({ asOf: `${BOOKING_DATE}T20:30:00.000Z` });

    expect(res.status).toBe(200);
    expect(res.body.gameSlotsStarted).toBe(0);
    expect(res.body.gameSlotsSkipped).toBe(1);
    expect(gameSlotPicks).toEqual([[42, NODE_B, null, "no_candidate"]]);
  });

  it("flows v2 media: a node's media flows onto the whatsapp_messages row (post-reveal)", async () => {
    const { app, insertedMedia } = makeSeqApp({
      flowNodes: [
        flowNode({
          id: NODE_A,
          content_nl: "Kijkje achter de schermen 👀",
          media_url: "https://x/peek.jpg",
          media_mime: "image/jpeg",
          media_spoiler_safe: false, // reveal segment fires AT reveal → step 1 → allowed
        }),
      ],
    });
    const res = await request(app)
      .post("/tasks/dayof")
      .set("X-Worker-Token", "test-secret")
      .send({ asOf: ASOF });

    expect(res.status).toBe(200);
    expect(res.body.flowMessages).toBe(1);
    expect(res.body.guardrailBlocked).toBe(0);
    expect(insertedMedia.get(`flow:${FAMILY}:${NODE_A}`)).toEqual(["https://x/peek.jpg", "image/jpeg"]);
  });

  it("flows v2: game slots for a couple without a phone are skipped with no_phone", async () => {
    const { app, gameSlotPicks } = makeSeqApp({
      flowNodes: [
        flowNode({ id: NODE_B, step_order: 1, segment: "during_restaurant", type: "game_slot", slot_mode: "matched", content_nl: null, offset_min: 20 }),
      ],
      noPhone: true,
    });
    const res = await request(app)
      .post("/tasks/dayof")
      .set("X-Worker-Token", "test-secret")
      .send({ asOf: `${BOOKING_DATE}T20:30:00.000Z` });

    expect(res.status).toBe(200);
    expect(res.body.gameSlotsSkipped).toBe(1);
    expect(gameSlotPicks).toEqual([[42, NODE_B, null, "no_phone"]]);
  });

  it("flows v2: re-runs are idempotent via flow step keys", async () => {
    const { app, insertedSteps } = makeSeqApp({
      flowNodes: [flowNode({ id: NODE_A })],
      alreadyScheduled: [`flow:${FAMILY}:${NODE_A}`],
    });
    const res = await request(app)
      .post("/tasks/dayof")
      .set("X-Worker-Token", "test-secret")
      .send({ asOf: ASOF });

    expect(res.status).toBe(200);
    expect(res.body.flowMessages).toBe(0);
    expect(insertedSteps).toEqual([]);
  });
});

describe("POST /tasks/retention — auth guard (NOVA-22)", () => {
  it("returns 401 without X-Worker-Token", async () => {
    const app = makeApp();
    const res = await request(app).post("/tasks/retention").send({});
    expect(res.status).toBe(401);
  });

  it("returns 422 with a malformed asOf", async () => {
    const app = makeApp();
    const res = await request(app)
      .post("/tasks/retention")
      .set("X-Worker-Token", "test-secret")
      .send({ asOf: "not-a-date" });
    expect(res.status).toBe(422);
  });

  it("returns 422 with a non-positive retentionDays", async () => {
    const app = makeApp();
    const res = await request(app)
      .post("/tasks/retention")
      .set("X-Worker-Token", "test-secret")
      .send({ retentionDays: -5 });
    expect(res.status).toBe(422);
  });
});

describe("POST /tasks/retention — anonymize sweep (NOVA-22)", () => {
  it("scrubs stale bookings/messages/reviews/users with UPDATEs only (no deletes)", async () => {
    const seen: string[] = [];
    const dbWithTransaction = vi.fn().mockImplementation(async (fn) => {
      const client = {
        query: vi.fn().mockImplementation(async (sql: string) => {
          seen.push(sql);
          if (sql.includes("UPDATE bookings")) return { rows: [{ booking_id: 11 }, { booking_id: 12 }] };
          if (sql.includes("UPDATE whatsapp_messages")) return { rows: [{ id: 1 }] };
          if (sql.includes("UPDATE partner_messages")) return { rows: [{ id: 2 }, { id: 3 }] };
          if (sql.includes("UPDATE experience_review")) return { rows: [{ review_id: 5 }] };
          if (sql.includes("UPDATE users")) return { rows: [{ user_id: 9 }] };
          return { rows: [] };
        }),
      };
      return fn(client);
    });

    const app = createApp({
      dbQuery: makeNullDbQuery(),
      dbWithTransaction: dbWithTransaction as WorkerDeps["dbWithTransaction"],
      workerSecret: "test-secret",
      fetchImpl: vi.fn(),
    });

    const res = await request(app)
      .post("/tasks/retention")
      .set("X-Worker-Token", "test-secret")
      .send({ asOf: "2026-06-30T00:00:00.000Z", retentionDays: 730 });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      ok: true,
      retentionDays: 730,
      bookingsAnonymized: 2,
      messagesAnonymized: 3,
      reviewsAnonymized: 1,
      usersAnonymized: 1,
    });
    // Hard rail §24.2: anonymization is UPDATE-only — never a row delete.
    expect(seen.every((s) => !/\bDELETE\b/i.test(s))).toBe(true);
    // Billing ledger (financial record) is never touched by the sweep.
    expect(seen.every((s) => !s.includes("billing_ledger"))).toBe(true);
  });

  it("counts nothing and skips child UPDATEs when no bookings are stale", async () => {
    const seen: string[] = [];
    const dbWithTransaction = vi.fn().mockImplementation(async (fn) => {
      const client = {
        query: vi.fn().mockImplementation(async (sql: string) => {
          seen.push(sql);
          if (sql.includes("UPDATE users")) return { rows: [] };
          return { rows: [] }; // UPDATE bookings returns no rows → nothing stale
        }),
      };
      return fn(client);
    });

    const app = createApp({
      dbQuery: makeNullDbQuery(),
      dbWithTransaction: dbWithTransaction as WorkerDeps["dbWithTransaction"],
      workerSecret: "test-secret",
      fetchImpl: vi.fn(),
    });

    const res = await request(app)
      .post("/tasks/retention")
      .set("X-Worker-Token", "test-secret")
      .send({});

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, bookingsAnonymized: 0, messagesAnonymized: 0 });
    // No stale bookings → no message/review child UPDATEs attempted.
    expect(seen.some((s) => s.includes("whatsapp_messages"))).toBe(false);
    expect(seen.some((s) => s.includes("experience_review"))).toBe(false);
  });

  it("scrubs email_messages PII for anonymized users (NOVA-310 marketing queue)", async () => {
    const seen: string[] = [];
    const dbWithTransaction = vi.fn().mockImplementation(async (fn) => {
      const client = {
        query: vi.fn().mockImplementation(async (sql: string) => {
          seen.push(sql);
          // Only the anonymized user's row (id 42) matches the WHERE clause —
          // a non-anonymized user's row is structurally excluded by the
          // `anonymized_at IS NOT NULL` subquery, so it is never returned here.
          if (sql.includes("UPDATE email_messages")) return { rows: [{ id: 42 }] };
          return { rows: [] };
        }),
      };
      return fn(client);
    });

    const app = createApp({
      dbQuery: makeNullDbQuery(),
      dbWithTransaction: dbWithTransaction as WorkerDeps["dbWithTransaction"],
      workerSecret: "test-secret",
      fetchImpl: vi.fn(),
    });

    const res = await request(app)
      .post("/tasks/retention")
      .set("X-Worker-Token", "test-secret")
      .send({});

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, emailMessagesAnonymized: 1 });

    const emailSql = seen.find((s) => s.includes("UPDATE email_messages"));
    expect(emailSql).toBeDefined();
    expect(emailSql).toMatch(/anonymized_at IS NOT NULL/);
    expect(emailSql).toMatch(/to_email <> ''/);
    // headers holds the rendered (stateless) List-Unsubscribe URL — it MUST be
    // scrubbed too, else an anonymized row keeps a working unsubscribe link.
    expect(emailSql).toMatch(/headers\s*=\s*'\{\}'::jsonb/);
    // Hard rail §24.2: anonymization is UPDATE-only — never a row delete.
    expect(seen.every((s) => !/\bDELETE\b/i.test(s))).toBe(true);
  });

  it("leaves email_messages untouched when no users are anonymized yet", async () => {
    const dbWithTransaction = vi.fn().mockImplementation(async (fn) => {
      const client = {
        // No anonymized users → the WHERE user_id IN (...) subquery matches
        // nothing, so every UPDATE (including email_messages) returns no rows.
        query: vi.fn().mockResolvedValue({ rows: [] }),
      };
      return fn(client);
    });

    const app = createApp({
      dbQuery: makeNullDbQuery(),
      dbWithTransaction: dbWithTransaction as WorkerDeps["dbWithTransaction"],
      workerSecret: "test-secret",
      fetchImpl: vi.fn(),
    });

    const res = await request(app)
      .post("/tasks/retention")
      .set("X-Worker-Token", "test-secret")
      .send({});

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, emailMessagesAnonymized: 0 });
    // A user set that is empty also leaves conversions untouched (Phase 2).
    expect(res.body).toMatchObject({ conversionsAnonymized: 0 });
  });

  it("nulls conversions.user_id for anonymized users but keeps the row (NOVA-311)", async () => {
    const seen: string[] = [];
    const dbWithTransaction = vi.fn().mockImplementation(async (fn) => {
      const client = {
        query: vi.fn().mockImplementation(async (sql: string) => {
          seen.push(sql);
          // Only anonymized users' rows match the scoping subquery — a
          // non-anonymized user's conversion row is structurally excluded by
          // `anonymized_at IS NOT NULL`, so it is never returned (untouched).
          if (sql.includes("UPDATE conversions")) return { rows: [{ id: 7 }] };
          return { rows: [] };
        }),
      };
      return fn(client);
    });

    const app = createApp({
      dbQuery: makeNullDbQuery(),
      dbWithTransaction: dbWithTransaction as WorkerDeps["dbWithTransaction"],
      workerSecret: "test-secret",
      fetchImpl: vi.fn(),
    });

    const res = await request(app)
      .post("/tasks/retention")
      .set("X-Worker-Token", "test-secret")
      .send({});

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, conversionsAnonymized: 1 });

    const convSql = seen.find((s) => s.includes("UPDATE conversions"));
    expect(convSql).toBeDefined();
    // Scoped to anonymized users only → non-anonymized users' rows untouched.
    expect(convSql).toMatch(/anonymized_at IS NOT NULL/);
    // Only the FK linkage is severed; the aggregate row itself survives.
    expect(convSql).toMatch(/SET user_id = NULL/);
    // Idempotency guard: once nulled the row no longer matches → re-runs no-op.
    expect(convSql).toMatch(/user_id IS NOT NULL/);
    // Hard rail §24.2: anonymization is UPDATE-only — the row is never deleted.
    expect(seen.every((s) => !/\bDELETE\b/i.test(s))).toBe(true);
  });

  it("scrubs push_subscriptions token + push_messages PII for anonymized users (NOVA-313)", async () => {
    const seen: string[] = [];
    const dbWithTransaction = vi.fn().mockImplementation(async (fn) => {
      const client = {
        query: vi.fn().mockImplementation(async (sql: string) => {
          seen.push(sql);
          // Only anonymized users' rows match the WHERE user_id IN (anonymized)
          // subquery — a NON-anonymized user's push rows are structurally
          // excluded by that subquery, so they are never returned (untouched).
          if (sql.includes("UPDATE push_subscriptions")) return { rows: [{ id: 7 }] };
          if (sql.includes("UPDATE push_messages")) return { rows: [{ id: 8 }, { id: 9 }] };
          return { rows: [] };
        }),
      };
      return fn(client);
    });

    const app = createApp({
      dbQuery: makeNullDbQuery(),
      dbWithTransaction: dbWithTransaction as WorkerDeps["dbWithTransaction"],
      workerSecret: "test-secret",
      fetchImpl: vi.fn(),
    });

    const res = await request(app)
      .post("/tasks/retention")
      .set("X-Worker-Token", "test-secret")
      .send({});

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      ok: true,
      pushSubscriptionsAnonymized: 1,
      pushMessagesAnonymized: 2,
    });

    // push_subscriptions (NOVA-313): the FCM device token is nulled AND
    // revoked_at stamped, scoped to anonymized users, idempotency-guarded on
    // fcm_token (once nulled the row no longer matches → re-runs are no-ops).
    const subSql = seen.find((s) => s.includes("UPDATE push_subscriptions"));
    expect(subSql).toBeDefined();
    expect(subSql).toMatch(/fcm_token\s*=\s*NULL/);
    expect(subSql).toMatch(/revoked_at\s*=\s*COALESCE\(revoked_at,\s*now\(\)\)/);
    expect(subSql).toMatch(/anonymized_at IS NOT NULL/);
    expect(subSql).toMatch(/fcm_token IS NOT NULL/);

    // push_messages (NOVA-313): title/body/deep_link scrubbed to empty, scoped
    // to anonymized users, idempotency-guarded on title (already-scrubbed rows
    // no longer match).
    const msgSql = seen.find((s) => s.includes("UPDATE push_messages"));
    expect(msgSql).toBeDefined();
    expect(msgSql).toMatch(/title\s*=\s*''/);
    expect(msgSql).toMatch(/body\s*=\s*''/);
    expect(msgSql).toMatch(/deep_link\s*=\s*''/);
    expect(msgSql).toMatch(/anonymized_at IS NOT NULL/);
    expect(msgSql).toMatch(/title <> ''/);

    // Hard rail §24.2: the push scrub is UPDATE-only — never a row delete.
    expect(seen.every((s) => !/\bDELETE\b/i.test(s))).toBe(true);
  });

  it("leaves push_subscriptions/push_messages untouched when no users are anonymized yet (NOVA-313)", async () => {
    const dbWithTransaction = vi.fn().mockImplementation(async (fn) => {
      const client = {
        // No anonymized users → the WHERE user_id IN (...) subquery matches
        // nothing, so every push UPDATE returns no rows.
        query: vi.fn().mockResolvedValue({ rows: [] }),
      };
      return fn(client);
    });

    const app = createApp({
      dbQuery: makeNullDbQuery(),
      dbWithTransaction: dbWithTransaction as WorkerDeps["dbWithTransaction"],
      workerSecret: "test-secret",
      fetchImpl: vi.fn(),
    });

    const res = await request(app)
      .post("/tasks/retention")
      .set("X-Worker-Token", "test-secret")
      .send({});

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      ok: true,
      pushSubscriptionsAnonymized: 0,
      pushMessagesAnonymized: 0,
    });
  });
});

describe("POST /tasks/contingency — auth guard (NOVA-17)", () => {
  it("returns 401 without X-Worker-Token", async () => {
    const app = makeApp();
    const res = await request(app).post("/tasks/contingency").send({});
    expect(res.status).toBe(401);
  });

  it("returns 422 with a malformed asOf", async () => {
    const app = makeApp();
    const res = await request(app)
      .post("/tasks/contingency")
      .set("X-Worker-Token", "test-secret")
      .send({ asOf: "not-a-date" });
    expect(res.status).toBe(422);
  });

  it("returns an empty summary when no bookings are due", async () => {
    const app = makeApp();
    const res = await request(app)
      .post("/tasks/contingency")
      .set("X-Worker-Token", "test-secret")
      .send({});
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, processed: 0, flagged: 0, degraded: 0 });
  });
});

describe("POST /tasks/contingency — weather sweep (NOVA-17)", () => {
  // One confirmed booking whose matched activity (#10) is outdoor + weather
  // sensitive, with an indoor alternative (#12) ranked among its candidates.
  function makeSweepDbQuery() {
    return vi.fn().mockImplementation(async (sql: string) => {
      if (sql.includes("status IN ('confirmed','day_of')")) {
        return {
          rows: [
            {
              booking_id: 5,
              date: "2026-07-03",
              slot_id: 1,
              matched_entity_id: 10,
              indoor_outdoor: "outdoor",
              weather_sensitive: true,
              lat: 51.21,
              lng: 4.4,
              home_lat: 51.2194,
              home_lng: 4.4025,
            },
          ],
        };
      }
      if (sql.includes("FROM match_candidates")) {
        return {
          rows: [
            { entity_id: 10, rank: 1, indoor_outdoor: "outdoor", weather_sensitive: true },
            { entity_id: 12, rank: 2, indoor_outdoor: "indoor", weather_sensitive: true },
          ],
        };
      }
      return { rows: [] };
    });
  }

  const poorFetch = () =>
    vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        daily: { precipitation_probability_max: [85], windspeed_10m_max: [20] },
      }),
    });

  it("flags an at-risk outdoor match and recommends an indoor alternative", async () => {
    const inserts: string[] = [];
    const dbWithTransaction = vi.fn().mockImplementation(async (fn) => {
      const client = {
        query: vi.fn().mockImplementation(async (sql: string) => {
          if (sql.includes("INSERT INTO booking_contingency")) {
            inserts.push(sql);
            return { rows: [{ id: 1 }] };
          }
          return { rows: [] };
        }),
      };
      return fn(client);
    });

    const app = createApp({
      dbQuery: makeSweepDbQuery() as WorkerDeps["dbQuery"],
      dbWithTransaction: dbWithTransaction as WorkerDeps["dbWithTransaction"],
      workerSecret: "test-secret",
      fetchImpl: poorFetch(),
    });

    const res = await request(app)
      .post("/tasks/contingency")
      .set("X-Worker-Token", "test-secret")
      .send({ asOf: "2026-07-02T10:00:00.000Z" });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, processed: 1, flagged: 1, recommended: 1, degraded: 0 });
    expect(inserts[0]).toMatch(/ON CONFLICT \(booking_id\) DO NOTHING/);
  });

  it("degrades gracefully (counts degraded, no flag) when the provider is down", async () => {
    const dbWithTransaction = vi.fn().mockImplementation(async (fn) =>
      fn({ query: vi.fn().mockResolvedValue({ rows: [] }) })
    );

    const app = createApp({
      dbQuery: makeSweepDbQuery() as WorkerDeps["dbQuery"],
      dbWithTransaction: dbWithTransaction as WorkerDeps["dbWithTransaction"],
      workerSecret: "test-secret",
      fetchImpl: vi.fn().mockResolvedValue({ ok: false, status: 503 }),
    });

    const res = await request(app)
      .post("/tasks/contingency")
      .set("X-Worker-Token", "test-secret")
      .send({ asOf: "2026-07-02T10:00:00.000Z" });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, processed: 1, flagged: 0, degraded: 1 });
  });
});

describe("POST /tasks/match — full mock flow", () => {
  it("returns 200 when booking found and processed (queued→matching→awaiting_approval)", async () => {
    const dbQuery = vi.fn().mockImplementation(async (sql: string) => {
      // booking load
      if (sql.includes("FROM bookings")) {
        return {
          rows: [
            {
              booking_id: 42,
              user_id: 1,
              type: "single",
              group_size: 2,
              budget_tier: 2,
              date: "2026-07-12",
              home_lat: 51.2194,
              home_lng: 4.4025,
              max_distance_km: 50,
              travel_mode: "car",
              status: "queued",
              accessibility_needs: [],
              language: "nl",
            },
          ],
        };
      }
      // slots
      if (sql.includes("FROM booking_slots")) {
        return { rows: [{ slot_id: 1, slot_type: "activity", chosen_category: null }] };
      }
      // taste profile
      if (sql.includes("FROM user_taste_profile")) {
        return {
          rows: [
            {
              axis_active_calm: 0,
              axis_handson_spectator: 0,
              axis_novelty_comfort: 0,
              axis_heady_sensory: 0,
              axis_lively_intimate: 0,
              category_vector: {},
            },
          ],
        };
      }
      // cuisine blocklist
      if (sql.includes("user_cuisine_blocklist")) return { rows: [] };
      // history
      if (sql.includes("user_experience_history")) return { rows: [] };
      // activities
      if (sql.includes("FROM activities")) {
        return {
          rows: [
            {
              activity_id: 10,
              partner_id: 1,
              lat: 51.2105,
              lng: 4.3989,
              price_tier: 2,
              capacity_min: 2,
              capacity_max: 20,
              indoor_outdoor: "indoor",
              weather_sensitive: false,
              accessibility_flags: [],
              axis_scores: {},
              category_vector: {},
              partner_created_at: new Date(Date.now() - 400 * 86400000).toISOString(),
            },
          ],
        };
      }
      // activity_has_category
      if (sql.includes("activity_has_category")) return { rows: [] };
      return { rows: [] };
    });

    // Track which transaction call we're in: first = status advance queued→matching,
    // second = persist candidates + matching→awaiting_approval
    let txCall = 0;
    const dbWithTransaction = vi.fn().mockImplementation(async (fn) => {
      txCall++;
      const callIndex = txCall;
      const client = {
        query: vi.fn().mockImplementation(async (sql: string) => {
          if (sql.includes("FOR UPDATE")) {
            // First tx: current status is queued; second tx: current status is matching
            return { rows: [{ status: callIndex === 1 ? "queued" : "matching" }] };
          }
          if (sql.includes("UPDATE bookings")) return { rows: [] };
          if (sql.includes("count(*)") && sql.includes("match_candidates")) {
            // idempotency guard: no prior candidates → proceed with inserts
            return { rows: [{ count: 0 }] };
          }
          if (sql.includes("INSERT INTO match_candidates")) return { rows: [] };
          return { rows: [] };
        }),
      };
      return fn(client);
    });

    const app = createApp({
      dbQuery: dbQuery as WorkerDeps["dbQuery"],
      dbWithTransaction: dbWithTransaction as WorkerDeps["dbWithTransaction"],
      workerSecret: "test-secret",
      fetchImpl: vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          daily: {
            precipitation_probability_max: [10],
            windspeed_10m_max: [15],
          },
        }),
      }),
    });

    const res = await request(app)
      .post("/tasks/match")
      .set("X-Worker-Token", "test-secret")
      .send({ bookingId: 42 });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, bookingId: 42 });
  });
});

// ─── Restriction model (A1 regression): PROFILE restrictions hard-gate ───────
describe("POST /tasks/match — profile accessibility restriction hard gate (A1)", () => {
  it("excludes a non-accessible venue for a PROFILE wheelchair need, even when the booking-form array is empty", async () => {
    const dbQuery = vi.fn().mockImplementation(async (sql: string) => {
      if (sql.includes("FROM bookings")) {
        return {
          rows: [
            {
              booking_id: 42,
              user_id: 1,
              type: "single",
              group_size: 2,
              budget_tier: 2,
              date: "2026-07-12",
              home_lat: 51.2194,
              home_lng: 4.4025,
              max_distance_km: 50,
              travel_mode: "car",
              status: "queued",
              accessibility_needs: [], // booking-form is EMPTY — the old dead gate saw only this
              language: "nl",
            },
          ],
        };
      }
      if (sql.includes("FROM booking_slots")) {
        return { rows: [{ slot_id: 1, slot_type: "activity", chosen_category: null }] };
      }
      if (sql.includes("FROM user_taste_profile")) {
        return {
          rows: [
            {
              axis_active_calm: 0,
              axis_handson_spectator: 0,
              axis_novelty_comfort: 0,
              axis_heady_sensory: 0,
              axis_lively_intimate: 0,
              category_vector: {},
            },
          ],
        };
      }
      if (sql.includes("user_cuisine_blocklist")) return { rows: [] };
      // The wheelchair need lives ONLY in the profile (user_restrictions).
      if (sql.includes("FROM user_restrictions")) return { rows: [{ restriction: "wheelchair" }] };
      if (sql.includes("user_experience_history")) return { rows: [] };
      if (sql.includes("FROM activities")) {
        return {
          rows: [
            {
              activity_id: 10, // accessible → must survive
              partner_id: 1,
              lat: 51.2105,
              lng: 4.3989,
              price_tier: 2,
              capacity_min: 2,
              capacity_max: 20,
              indoor_outdoor: "indoor",
              weather_sensitive: false,
              accessibility_flags: ["wheelchair"],
              exposure_tags: [],
              min_age: null,
              axis_scores: {},
              category_vector: {},
              partner_created_at: new Date(Date.now() - 400 * 86400000).toISOString(),
            },
            {
              activity_id: 11, // NOT accessible → must be excluded by the profile gate
              partner_id: 1,
              lat: 51.2105,
              lng: 4.3989,
              price_tier: 2,
              capacity_min: 2,
              capacity_max: 20,
              indoor_outdoor: "indoor",
              weather_sensitive: false,
              accessibility_flags: [],
              exposure_tags: [],
              min_age: null,
              axis_scores: {},
              category_vector: {},
              partner_created_at: new Date(Date.now() - 400 * 86400000).toISOString(),
            },
          ],
        };
      }
      if (sql.includes("activity_has_category")) return { rows: [] };
      return { rows: [] };
    });

    const insertedEntityIds: number[] = [];
    let txCall = 0;
    const dbWithTransaction = vi.fn().mockImplementation(async (fn) => {
      txCall++;
      const callIndex = txCall;
      const client = {
        query: vi.fn().mockImplementation(async (sql: string, params?: unknown[]) => {
          if (sql.includes("FOR UPDATE")) {
            return { rows: [{ status: callIndex === 1 ? "queued" : "matching" }] };
          }
          if (sql.includes("UPDATE bookings")) return { rows: [] };
          if (sql.includes("count(*)") && sql.includes("match_candidates")) {
            return { rows: [{ count: 0 }] };
          }
          if (sql.includes("INSERT INTO match_candidates")) {
            if (params) insertedEntityIds.push(params[2] as number);
            return { rows: [] };
          }
          return { rows: [] };
        }),
      };
      return fn(client);
    });

    const app = createApp({
      dbQuery: dbQuery as WorkerDeps["dbQuery"],
      dbWithTransaction: dbWithTransaction as WorkerDeps["dbWithTransaction"],
      workerSecret: "test-secret",
      fetchImpl: vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ daily: { precipitation_probability_max: [10], windspeed_10m_max: [15] } }),
      }),
    });

    const res = await request(app)
      .post("/tasks/match")
      .set("X-Worker-Token", "test-secret")
      .send({ bookingId: 42 });

    expect(res.status).toBe(200);
    // The accessible venue survives; the non-accessible one is hard-excluded by
    // the PROFILE restriction (the fix — the gate no longer reads only the
    // always-empty booking-form array).
    expect(insertedEntityIds).toContain(10);
    expect(insertedEntityIds).not.toContain(11);
  });
});

// ─── J2 (spec D2): /tasks/match — preferred-entity pinning ───────────────────

describe("POST /tasks/match — preferred-entity pinning (J2)", () => {
  /**
   * Two Antwerp activities: #10 nearby (scores high), #11 further out (scores
   * lower but still eligible at budget/price tier 2). `preferredPriceTier`
   * controls #11's eligibility: tier 2 passes the budget filter, tier 5 fails it.
   */
  function makeMatchApp(opts: {
    preferredEntityId: number | null;
    preferredPriceTier: number;
    candidateInserts: unknown[][];
  }) {
    const dbQuery = vi.fn().mockImplementation(async (sql: string) => {
      if (sql.includes("FROM bookings")) {
        return {
          rows: [
            {
              booking_id: 42,
              user_id: 1,
              type: "single",
              group_size: 2,
              budget_tier: 2,
              date: "2026-07-12",
              home_lat: 51.2194,
              home_lng: 4.4025,
              max_distance_km: 50,
              travel_mode: "car",
              status: "queued",
              accessibility_needs: [],
              language: "nl",
            },
          ],
        };
      }
      if (sql.includes("FROM booking_slots")) {
        return {
          rows: [
            {
              slot_id: 1,
              slot_type: "activity",
              chosen_category: null,
              preferred_entity_id: opts.preferredEntityId,
            },
          ],
        };
      }
      if (sql.includes("FROM user_taste_profile")) {
        return {
          rows: [
            {
              // active_calm 0.8 differentiates #10 (matching axes) from #11
              // (neutral): distance no longer scores (hard gate only, operator
              // amendment 2026-07-08), so fixtures differ on a real component.
              axis_active_calm: 0.8,
              axis_handson_spectator: 0,
              axis_novelty_comfort: 0,
              axis_heady_sensory: 0,
              axis_lively_intimate: 0,
              category_vector: {},
            },
          ],
        };
      }
      if (sql.includes("user_cuisine_blocklist")) return { rows: [] };
      if (sql.includes("user_experience_history")) return { rows: [] };
      if (sql.includes("FROM activities")) {
        const base = {
          partner_id: 1,
          capacity_min: 2,
          capacity_max: 20,
          indoor_outdoor: "indoor",
          weather_sensitive: false,
          accessibility_flags: [],
          axis_scores: {},
          category_vector: {},
          partner_created_at: new Date(Date.now() - 400 * 86400000).toISOString(),
        };
        return {
          rows: [
            // Axis-matched (active_calm 0.8 ≈ user) → outranks #11 on score.
            // (Distance is a hard gate, not a score component, since the
            // 2026-07-08 operator amendment — so the differentiator is axes.)
            {
              ...base,
              activity_id: 10,
              lat: 51.2105,
              lng: 4.3989,
              price_tier: 2,
              axis_scores: { active_calm: 0.8 },
            },
            // Neutral axes → eligible but lower-scoring (unless price_tier
            // bumps it out of budget).
            {
              ...base,
              activity_id: 11,
              lat: 51.35,
              lng: 4.6,
              price_tier: opts.preferredPriceTier,
            },
          ],
        };
      }
      if (sql.includes("activity_has_category")) return { rows: [] };
      return { rows: [] };
    });

    let txCall = 0;
    const dbWithTransaction = vi.fn().mockImplementation(async (fn) => {
      txCall++;
      const callIndex = txCall;
      const client = {
        query: vi.fn().mockImplementation(async (sql: string, params: unknown[]) => {
          if (sql.includes("FOR UPDATE")) {
            return { rows: [{ status: callIndex === 1 ? "queued" : "matching" }] };
          }
          if (sql.includes("count(*)") && sql.includes("match_candidates")) {
            return { rows: [{ count: 0 }] };
          }
          if (sql.includes("INSERT INTO match_candidates")) {
            opts.candidateInserts.push(params);
            return { rows: [] };
          }
          return { rows: [] };
        }),
      };
      return fn(client);
    });

    return createApp({
      dbQuery: dbQuery as WorkerDeps["dbQuery"],
      dbWithTransaction: dbWithTransaction as WorkerDeps["dbWithTransaction"],
      workerSecret: "test-secret",
      fetchImpl: vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          daily: {
            precipitation_probability_max: [10],
            windspeed_10m_max: [15],
          },
        }),
      }),
    });
  }

  it("pins an eligible preferred entity at rank 1 with breakdown.pinned=true and its real score", async () => {
    const candidateInserts: unknown[][] = [];
    const app = makeMatchApp({
      preferredEntityId: 11,
      preferredPriceTier: 2,
      candidateInserts,
    });

    const res = await request(app)
      .post("/tasks/match")
      .set("X-Worker-Token", "test-secret")
      .send({ bookingId: 42 });

    expect(res.status).toBe(200);
    // params: [booking_id, slot_type, entity_id, score, rank, breakdown_json]
    expect(candidateInserts).toHaveLength(2);
    const first = candidateInserts.find((p) => p[4] === 1)!;
    const second = candidateInserts.find((p) => p[4] === 2)!;
    expect(first[2]).toBe(11); // preferred pinned at rank 1
    expect(second[2]).toBe(10); // higher scorer shifted to rank 2
    const pinnedBreakdown = JSON.parse(first[5] as string);
    expect(pinnedBreakdown.pinned).toBe(true);
    const otherBreakdown = JSON.parse(second[5] as string);
    expect(otherBreakdown.pinned).toBeUndefined();
    // Real scores, not faked: the pinned entity keeps its lower score.
    expect(first[3] as number).toBeLessThan(second[3] as number);
  });

  it("silently ignores an ineligible preferred entity (fails the budget filter)", async () => {
    const candidateInserts: unknown[][] = [];
    const app = makeMatchApp({
      preferredEntityId: 11,
      preferredPriceTier: 4, // budget_tier 2 → |4−2| > 1, price filter drops it
      candidateInserts,
    });

    const res = await request(app)
      .post("/tasks/match")
      .set("X-Worker-Token", "test-secret")
      .send({ bookingId: 42 });

    expect(res.status).toBe(200);
    // Only #10 survives; nothing is pinned.
    expect(candidateInserts).toHaveLength(1);
    expect(candidateInserts[0]![2]).toBe(10);
    expect(candidateInserts[0]![4]).toBe(1);
    const breakdown = JSON.parse(candidateInserts[0]![5] as string);
    expect(breakdown.pinned).toBeUndefined();
  });

  it("ranks normally when no preferred entity is set", async () => {
    const candidateInserts: unknown[][] = [];
    const app = makeMatchApp({
      preferredEntityId: null,
      preferredPriceTier: 2,
      candidateInserts,
    });

    const res = await request(app)
      .post("/tasks/match")
      .set("X-Worker-Token", "test-secret")
      .send({ bookingId: 42 });

    expect(res.status).toBe(200);
    expect(candidateInserts).toHaveLength(2);
    const first = candidateInserts.find((p) => p[4] === 1)!;
    expect(first[2]).toBe(10); // highest score leads, no pin anywhere
    for (const params of candidateInserts) {
      expect(JSON.parse(params[5] as string).pinned).toBeUndefined();
    }
  });
});

// ─── NOVA-295: /tasks/dispatch ────────────────────────────────────────────────

describe("POST /tasks/dispatch — auth guard (NOVA-295)", () => {
  it("returns 401 without X-Worker-Token", async () => {
    const app = makeApp();
    const res = await request(app).post("/tasks/dispatch").send({});
    expect(res.status).toBe(401);
  });

  it("returns 422 with a malformed asOf", async () => {
    const app = makeApp();
    const res = await request(app)
      .post("/tasks/dispatch")
      .set("X-Worker-Token", "test-secret")
      .send({ asOf: "not-a-date" });
    expect(res.status).toBe(422);
  });

  it("returns empty summary when sendWhatsApp is not injected", async () => {
    const app = makeApp(); // no sendWhatsApp in makeApp default
    const res = await request(app)
      .post("/tasks/dispatch")
      .set("X-Worker-Token", "test-secret")
      .send({});
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, dispatched: 0, failed: 0 });
  });
});

describe("POST /tasks/dispatch — send sweep (NOVA-295)", () => {
  it("sends pending messages, records provider_message_id, counts dispatched", async () => {
    const sentCalls: Array<{ phone: string; body: string }> = [];
    const updatedRows: Array<{ msgId: string | null; status: string; id: number }> = [];

    const dbQuery = vi.fn().mockImplementation(async (sql: string) => {
      if (sql.includes("FROM whatsapp_messages") && sql.includes("sent_at IS NULL")) {
        return {
          rows: [
            { id: 101, booking_id: 1, user_id: 5, body: "Hoi Jana!", step_key: "day_of_reveal", to_phone: "+32499000001" },
            { id: 102, booking_id: 2, user_id: 6, body: "Hey Tom!", step_key: "dayof_post_activity", to_phone: "+32499000002" },
          ],
        };
      }
      return { rows: [] };
    });

    const dbWithTransaction = vi.fn().mockImplementation(async (fn) => {
      const client = {
        query: vi.fn().mockImplementation(async (sql: string, params?: unknown[]) => {
          if (sql.includes("UPDATE whatsapp_messages") && params) {
            updatedRows.push({
              msgId: params[0] as string | null,
              status: params[1] as string,
              id: params[2] as number,
            });
          }
          return { rows: [] };
        }),
      };
      return fn(client);
    });

    const sendWhatsApp = vi.fn().mockImplementation(async (phone: string, body: string) => {
      sentCalls.push({ phone, body });
      return `wamid.${phone.slice(-4)}`;
    });

    const app = createApp({
      dbQuery: dbQuery as WorkerDeps["dbQuery"],
      dbWithTransaction: dbWithTransaction as WorkerDeps["dbWithTransaction"],
      workerSecret: "test-secret",
      fetchImpl: vi.fn(),
      sendWhatsApp,
    });

    const res = await request(app)
      .post("/tasks/dispatch")
      .set("X-Worker-Token", "test-secret")
      .send({ asOf: "2026-07-03T12:00:00.000Z" });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, dispatched: 2, failed: 0 });
    expect(sentCalls).toHaveLength(2);
    expect(sentCalls[0]).toMatchObject({ phone: "+32499000001", body: "Hoi Jana!" });
    expect(updatedRows).toHaveLength(2);
    expect(updatedRows[0]!.status).toBe("sent");
    expect(updatedRows[0]!.msgId).toMatch(/^wamid\./);
  });

  it("counts failed when sendWhatsApp returns null (retries exhausted)", async () => {
    const updatedRows: Array<{ status: string }> = [];

    const dbQuery = vi.fn().mockImplementation(async (sql: string) => {
      if (sql.includes("FROM whatsapp_messages") && sql.includes("sent_at IS NULL")) {
        return {
          rows: [{ id: 201, booking_id: 3, user_id: 7, body: "Vandaag!", step_key: "day_of_reveal", to_phone: "+32499999999" }],
        };
      }
      return { rows: [] };
    });

    const dbWithTransaction = vi.fn().mockImplementation(async (fn) => {
      const client = {
        query: vi.fn().mockImplementation(async (sql: string, params?: unknown[]) => {
          if (sql.includes("UPDATE whatsapp_messages") && params) {
            updatedRows.push({ status: params[1] as string });
          }
          return { rows: [] };
        }),
      };
      return fn(client);
    });

    const sendWhatsApp = vi.fn().mockResolvedValue(null);

    const app = createApp({
      dbQuery: dbQuery as WorkerDeps["dbQuery"],
      dbWithTransaction: dbWithTransaction as WorkerDeps["dbWithTransaction"],
      workerSecret: "test-secret",
      fetchImpl: vi.fn(),
      sendWhatsApp,
    });

    const res = await request(app)
      .post("/tasks/dispatch")
      .set("X-Worker-Token", "test-secret")
      .send({});

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, dispatched: 0, failed: 1 });
    expect(updatedRows[0]?.status).toBe("failed");
  });

  it("skips messages with null body", async () => {
    const dbQuery = vi.fn().mockImplementation(async (sql: string) => {
      if (sql.includes("FROM whatsapp_messages") && sql.includes("sent_at IS NULL")) {
        return {
          rows: [{ id: 301, booking_id: 4, user_id: 8, body: null, step_key: "day_of_reveal", to_phone: "+32499111111" }],
        };
      }
      return { rows: [] };
    });

    const sendWhatsApp = vi.fn().mockResolvedValue("wamid.skip");

    const app = createApp({
      dbQuery: dbQuery as WorkerDeps["dbQuery"],
      dbWithTransaction: makeNullDbTx(),
      workerSecret: "test-secret",
      fetchImpl: vi.fn(),
      sendWhatsApp,
    });

    const res = await request(app)
      .post("/tasks/dispatch")
      .set("X-Worker-Token", "test-secret")
      .send({});

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, dispatched: 0, failed: 0 });
    expect(sendWhatsApp).not.toHaveBeenCalled();
  });
});

// ── scheduleMessage wiring (Task 7) ────────────────────────────────────────────
vi.mock("@novel/scheduling", () => ({ scheduleMessage: vi.fn() }));

describe("scheduleMessage wiring — handleOrchestrate", () => {
  it("schedules booking_approved immediately after insert", async () => {
    const { scheduleMessage } = await import("@novel/scheduling");

    // Same dbQuery/dbWithTransaction mock shape as the day-of sequence tests
    // above (keyed on SQL substrings), driving /tasks/orchestrate for a
    // booking in 'approved' status with no partner-webhook secret (legacy
    // mode) and no match candidates, so the transaction hits exactly the
    // booking_approved INSERT ... RETURNING id path.
    const dbQuery = vi.fn().mockImplementation(async (sql: string) => {
      if (sql.includes("FROM bookings b") && sql.includes("JOIN users u")) {
        return {
          rows: [{
            booking_id: 77,
            user_id: 9,
            date: "2026-08-01",
            start_time_pref: "20:00",
            group_size: 2,
            language: "nl",
            status: "approved",
            first_name: "Sam",
          }],
        };
      }
      if (sql.includes("FROM match_candidates")) return { rows: [] };
      if (sql.includes("FROM booking_slots")) return { rows: [] };
      return { rows: [] };
    });

    const dbWithTransaction = vi.fn().mockImplementation(async (fn) => {
      const client = {
        query: vi.fn().mockImplementation(async (sql: string) => {
          if (sql.includes("FOR UPDATE")) return { rows: [{ status: "approved" }] };
          if (sql.includes("INSERT INTO whatsapp_messages")) return { rows: [{ id: 501 }] };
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
    });

    const res = await request(app)
      .post("/tasks/orchestrate")
      .set("X-Worker-Token", "test-secret")
      .send({ bookingId: 77 });

    expect(res.status).toBe(200);
    expect(scheduleMessage).toHaveBeenCalledWith(
      expect.objectContaining({ channel: "whatsapp", messageId: 501 })
    );
  });
});

// ── T-24h essentials pass (spec H4, 2026-07-23) ────────────────────────────────
describe("POST /tasks/dayof — T-24h essentials (push + email, spec H4)", () => {
  // Booking 2026-07-03 20:00 Brussels (+02:00) → start = 18:00Z; T-24h = 07-02T18:00Z.
  const FIRE_ASOF = "2026-07-02T18:30:00.000Z"; // inside [T-24h, T)
  const EARLY_ASOF = "2026-07-02T17:00:00.000Z"; // T-25h → too early

  const VENUE_ROWS = [
    { slot_type: "activity", confirmed_time: null, dress_code: "sportief, dichte schoenen", essentials_nl: "Kom 10 minuten vroeger.", essentials_en: "Arrive 10 minutes early.", min_age: 16, accessibility_flags: ["step_free"] },
    { slot_type: "restaurant", confirmed_time: null, dress_code: "smart casual", essentials_nl: null, essentials_en: null, min_age: null, accessibility_flags: [] },
  ];

  function makeEssentialsApp(opts: {
    status?: string;
    alreadyQueued?: boolean;
    /** Fire-once pre-checks reflect this app's own earlier inserts (multi-sweep sims). */
    statefulDedupe?: boolean;
    language?: string;
    subs?: number[];
    venues?: Record<string, unknown>[];
  } = {}) {
    const pushInserts: unknown[][] = [];
    const emailInserts: unknown[][] = [];
    const waInserts: unknown[][] = [];
    const dbQuery = vi.fn().mockImplementation(async (sql: string, params?: unknown[]) => {
      if (sql.includes("FROM bookings") && sql.includes("status IN")) {
        return {
          rows: [{
            booking_id: 42, user_id: 7, date: "2026-07-03", start_time_pref: "20:00",
            status: opts.status ?? "confirmed", language: opts.language ?? "nl",
            dayof_plan: null, theme_id: null, occasion: null, group_size: 2,
            weather_hint: null, home_lat: null, home_lng: null, travel_mode: null,
            audience_type: null, theme_name: null, first_name: "Sam",
            phone: "+32470000001", email: "sam@example.com",
          }],
        };
      }
      // Fire-once pre-checks
      if (sql.includes("FROM push_messages") && sql.includes("template_key")) {
        if (opts.statefulDedupe) return { rows: pushInserts.length > 0 ? [{ ok: 1 }] : [] };
        return { rows: opts.alreadyQueued ? [{ ok: 1 }] : [] };
      }
      if (sql.includes("FROM email_messages") && sql.includes("dedupe_key")) {
        if (opts.statefulDedupe) return { rows: emailInserts.length > 0 ? [{ ok: 1 }] : [] };
        return { rows: opts.alreadyQueued ? [{ ok: 1 }] : [] };
      }
      // WA insert must match BEFORE the WA pre-check: the guarded INSERT's
      // NOT EXISTS clause also contains "FROM whatsapp_messages".
      if (sql.includes("INSERT INTO whatsapp_messages")) {
        waInserts.push(params ?? []);
        return { rows: [{ id: 970 }] };
      }
      if (sql.includes("FROM whatsapp_messages") && sql.includes("essentials_24h")) {
        if (opts.statefulDedupe) return { rows: waInserts.length > 0 ? [{ ok: 1 }] : [] };
        return { rows: opts.alreadyQueued ? [{ ok: 1 }] : [] };
      }
      // Essentials venue join (distinguished by dress_code selection)
      if (sql.includes("dress_code") && sql.includes("FROM booking_slots")) {
        return { rows: opts.venues ?? VENUE_ROWS };
      }
      if (sql.includes("FROM user_restrictions")) return { rows: [] };
      if (sql.includes("FROM push_subscriptions")) {
        return { rows: (opts.subs ?? [501, 502]).map((id) => ({ id })) };
      }
      if (sql.includes("INSERT INTO push_messages")) {
        pushInserts.push(params ?? []);
        return { rows: [{ id: 900 + pushInserts.length }] };
      }
      if (sql.includes("INSERT INTO email_messages")) {
        emailInserts.push(params ?? []);
        return { rows: [{ id: 950 }] };
      }
      return { rows: [] };
    });

    const dbWithTransaction = vi.fn().mockImplementation(async (fn) => {
      const client = {
        query: vi.fn().mockImplementation(async (sql: string) => {
          if (sql.includes("FOR UPDATE")) return { rows: [{ status: opts.status ?? "confirmed" }] };
          if (sql.includes("SELECT step_key FROM whatsapp_messages")) return { rows: [] };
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
    });
    return { app, pushInserts, emailInserts, waInserts, dbQuery };
  }

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("fires at/after T-24h: one push row per active device + one email + one whatsapp template row, all scheduled", async () => {
    const { scheduleMessage } = await import("@novel/scheduling");
    const { app, pushInserts, emailInserts, waInserts } = makeEssentialsApp();
    const res = await request(app)
      .post("/tasks/dayof").set("X-Worker-Token", "test-secret").send({ asOf: FIRE_ASOF });

    expect(res.status).toBe(200);
    expect(res.body.essentials24h).toBe(1);
    expect(pushInserts).toHaveLength(2); // 2 subscriptions
    expect(emailInserts).toHaveLength(1);
    expect(waInserts).toHaveLength(1);
    // Dedupe keys carry booking + subscription identity.
    expect(pushInserts[0]).toContain("essentials24:push:42:501");
    expect(pushInserts[1]).toContain("essentials24:push:42:502");
    expect(emailInserts[0]).toContain("essentials24:email:42");
    // Venue-anonymous NL content rode along.
    const emailFlat = JSON.stringify(emailInserts[0]);
    expect(emailFlat).toContain("sportief, dichte schoenen");
    expect(emailFlat).toContain("Kom 10 minuten vroeger.");
    // WA row body = the {{3}} content param: single "•"-joined line, no
    // greeting/outro (the Meta template carries those), no newlines.
    const waBody = String((waInserts[0] as unknown[])[2]);
    expect(waBody).toContain("sportief, dichte schoenen");
    expect(waBody).toContain(" • ");
    expect(waBody).not.toMatch(/\n|Hoi|Tot morgen/);
    expect(scheduleMessage).toHaveBeenCalledWith(expect.objectContaining({ channel: "push", messageId: 901 }));
    expect(scheduleMessage).toHaveBeenCalledWith(expect.objectContaining({ channel: "email", messageId: 950 }));
    expect(scheduleMessage).toHaveBeenCalledWith(expect.objectContaining({ channel: "whatsapp", messageId: 970 }));
  });

  it("does NOT fire before T-24h", async () => {
    const { app, pushInserts, emailInserts } = makeEssentialsApp();
    const res = await request(app)
      .post("/tasks/dayof").set("X-Worker-Token", "test-secret").send({ asOf: EARLY_ASOF });
    expect(res.status).toBe(200);
    expect(res.body.essentials24h).toBe(0);
    expect(pushInserts).toHaveLength(0);
    expect(emailInserts).toHaveLength(0);
  });

  it("does NOT fire for non-confirmed bookings", async () => {
    const { app, pushInserts, emailInserts } = makeEssentialsApp({ status: "queued" });
    const res = await request(app)
      .post("/tasks/dayof").set("X-Worker-Token", "test-secret").send({ asOf: FIRE_ASOF });
    expect(res.status).toBe(200);
    expect(pushInserts).toHaveLength(0);
    expect(emailInserts).toHaveLength(0);
  });

  it("already-queued booking is skipped without re-composing (idempotent re-sweep)", async () => {
    const { app, pushInserts, emailInserts, waInserts, dbQuery } = makeEssentialsApp({ alreadyQueued: true });
    const res = await request(app)
      .post("/tasks/dayof").set("X-Worker-Token", "test-secret").send({ asOf: FIRE_ASOF });
    expect(res.status).toBe(200);
    expect(res.body.essentials24h).toBe(0);
    expect(pushInserts).toHaveLength(0);
    expect(emailInserts).toHaveLength(0);
    expect(waInserts).toHaveLength(0);
    // The venue join never ran — the pre-check short-circuits the pass.
    const venueCalls = dbQuery.mock.calls.filter(
      (c: unknown[]) => typeof c[0] === "string" && (c[0] as string).includes("dress_code"),
    );
    expect(venueCalls).toHaveLength(0);
  });

  it("EN booking gets the EN body; venue names never appear", async () => {
    const { app, emailInserts } = makeEssentialsApp({ language: "en" });
    await request(app)
      .post("/tasks/dayof").set("X-Worker-Token", "test-secret").send({ asOf: FIRE_ASOF });
    const flat = JSON.stringify(emailInserts[0]);
    expect(flat).toContain("Arrive 10 minutes early.");
    expect(flat).not.toMatch(/Keramiekstudio|Brasserie/);
  });

  it("hourly base sweep (booking-aware cadence): Thursday-evening ticks fire exactly once, within [T-24h, T-23h)", async () => {
    // The 2026-07-23 sweep-cost design demotes the off-peak sweep to hourly.
    // Booking Fri 2026-07-03 20:00 Brussels → start 18:00Z; T-24h = Thu 07-02 18:00Z.
    const { app, pushInserts, emailInserts, waInserts } = makeEssentialsApp({ statefulDedupe: true });
    const counts: number[] = [];
    for (const hour of [15, 16, 17, 18, 19, 20]) {
      const res = await request(app)
        .post("/tasks/dayof").set("X-Worker-Token", "test-secret")
        .send({ asOf: `2026-07-02T${String(hour).padStart(2, "0")}:00:00.000Z` });
      expect(res.status).toBe(200);
      counts.push(res.body.essentials24h);
    }
    // Silent before T-24h; the 18:00Z tick fires (send lands ≤1h after T-24h,
    // so "24 hours ahead" stays honest); later ticks hit the dedupe pre-check.
    expect(counts).toEqual([0, 0, 0, 1, 0, 0]);
    expect(pushInserts).toHaveLength(2); // one per device, once across the whole sequence
    expect(emailInserts).toHaveLength(1);
    expect(waInserts).toHaveLength(1);
  });

  it("dispatch sends the essentials row as the Meta template with [name, time, content] params", async () => {
    const sendCalls: unknown[][] = [];
    const dbQuery = vi.fn().mockImplementation(async (sql: string) => {
      if (sql.includes("FROM whatsapp_messages") && sql.includes("sent_at IS NULL")) {
        return {
          rows: [{
            id: 970, booking_id: 42, user_id: 7, body: "Dresscode voor jullie avond: smart casual.",
            step_key: "essentials_24h", template_id: "essentials_24h", to_phone: "+32470000001",
            first_name: "Sam", language: "nl", date: "2026-07-03", start_time_pref: "20:00",
            media_url: null, media_mime: null, cta_url: null,
          }],
        };
      }
      return { rows: [] };
    });
    const dbWithTransaction = vi.fn().mockImplementation(async (fn) =>
      fn({ query: vi.fn().mockResolvedValue({ rows: [] }) }));
    const sendWhatsApp = vi.fn().mockImplementation(async (...args: unknown[]) => {
      sendCalls.push(args);
      return "wamid.essentials";
    });
    const app = createApp({
      dbQuery: dbQuery as WorkerDeps["dbQuery"],
      dbWithTransaction: dbWithTransaction as WorkerDeps["dbWithTransaction"],
      workerSecret: "test-secret",
      fetchImpl: vi.fn(),
      sendWhatsApp,
    });

    const res = await request(app)
      .post("/tasks/dispatch").set("X-Worker-Token", "test-secret")
      .send({ asOf: "2026-07-02T18:05:00.000Z" });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, dispatched: 1 });
    expect(sendCalls).toHaveLength(1);
    // 7th arg = the template send; a session message here would be rejected
    // by Meta outside the 24h window.
    expect(sendCalls[0]![6]).toEqual({
      name: "essentials_24h",
      languageCode: "nl",
      params: ["Sam", "20:00", "Dresscode voor jullie avond: smart casual."],
    });
  });
});
