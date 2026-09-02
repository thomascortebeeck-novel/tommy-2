/**
 * POST /tasks/revalidate — Wave 2 (review A5/A6) post-booking restriction
 * revalidation. No Postgres, no network — dbQuery is a vi.fn keyed on SQL
 * substrings (mirrors the /tasks/match full-mock-flow style in app.test.ts).
 */
import { describe, it, expect, vi } from "vitest";
import request from "supertest";
import { createApp, type WorkerDeps } from "../app.js";

// ── @novel/db is imported by app.ts at module load — stub so it never hits PG ──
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

interface AffectedRow {
  booking_id: number;
  user_id: number;
  slot_id: number;
  slot_type: "activity" | "restaurant";
  matched_entity_id: number | null;
}

interface ScenarioConfig {
  affected: AffectedRow[];
  restrictions?: string[];
  cuisineBlocklist?: string[];
  age?: number | null;
  /** current activity attributes returned by the `FROM activities` query. */
  activity?: { accessibility_flags: string[]; exposure_tags: string[]; min_age: number | null };
  /** current restaurant attributes returned by the `FROM restaurants` query. */
  restaurant?: { accessibility_flags: string[]; dietary_options: string[]; min_age: number | null };
  /** when false the INSERT hits ON CONFLICT DO NOTHING and returns no row. */
  insertReturnsRow?: boolean;
}

function makeApp(cfg: ScenarioConfig) {
  const affectedSql: string[] = [];
  const insertCalls: Array<{ sql: string; params: unknown[] }> = [];

  const dbQuery = vi.fn().mockImplementation(async (sql: string, params?: unknown[]) => {
    // The affected-bookings resolver (venue + user both JOIN booking_slots).
    if (sql.includes("FROM bookings") && sql.includes("JOIN booking_slots")) {
      affectedSql.push(sql);
      return { rows: cfg.affected };
    }
    if (sql.includes("FROM user_restrictions")) {
      return { rows: (cfg.restrictions ?? []).map((restriction) => ({ restriction })) };
    }
    if (sql.includes("FROM user_cuisine_blocklist")) {
      return { rows: (cfg.cuisineBlocklist ?? []).map((food_type) => ({ food_type })) };
    }
    if (sql.includes("age(dob)")) {
      return { rows: [{ age: cfg.age ?? null }] };
    }
    if (sql.includes("FROM activities")) {
      return { rows: cfg.activity ? [cfg.activity] : [] };
    }
    if (sql.includes("FROM restaurants")) {
      return { rows: cfg.restaurant ? [cfg.restaurant] : [] };
    }
    if (sql.includes("INSERT INTO booking_compliance_flags")) {
      insertCalls.push({ sql, params: params ?? [] });
      return { rows: cfg.insertReturnsRow === false ? [] : [{ id: 1 }] };
    }
    return { rows: [] };
  });

  const app = createApp({
    dbQuery: dbQuery as WorkerDeps["dbQuery"],
    dbWithTransaction: vi.fn() as WorkerDeps["dbWithTransaction"],
    workerSecret: "test-secret",
    fetchImpl: vi.fn(),
  });
  return { app, affectedSql, insertCalls };
}

describe("POST /tasks/revalidate — auth guard", () => {
  it("returns 401 without X-Worker-Token", async () => {
    const { app } = makeApp({ affected: [] });
    const res = await request(app)
      .post("/tasks/revalidate")
      .send({ trigger: "venue", entityType: "activity", entityId: 1 });
    expect(res.status).toBe(401);
  });

  it("returns 401 with wrong token", async () => {
    const { app } = makeApp({ affected: [] });
    const res = await request(app)
      .post("/tasks/revalidate")
      .set("X-Worker-Token", "wrong")
      .send({ trigger: "venue", entityType: "activity", entityId: 1 });
    expect(res.status).toBe(401);
  });

  it("returns 422 with an invalid body (missing entityId)", async () => {
    const { app } = makeApp({ affected: [] });
    const res = await request(app)
      .post("/tasks/revalidate")
      .set("X-Worker-Token", "test-secret")
      .send({ trigger: "venue", entityType: "activity" });
    expect(res.status).toBe(422);
  });
});

describe("POST /tasks/revalidate — venue trigger", () => {
  it("flags a matched in-window booking whose activity lost the needed accessibility flag", async () => {
    const { app, insertCalls } = makeApp({
      affected: [
        { booking_id: 42, user_id: 7, slot_id: 100, slot_type: "activity", matched_entity_id: 55 },
      ],
      restrictions: ["wheelchair"],
      // The activity no longer provides the wheelchair accommodation.
      activity: { accessibility_flags: [], exposure_tags: [], min_age: null },
      insertReturnsRow: true,
    });

    const res = await request(app)
      .post("/tasks/revalidate")
      .set("X-Worker-Token", "test-secret")
      .send({ trigger: "venue", entityType: "activity", entityId: 55 });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, checked: 1, flagged: 1 });

    // One INSERT into booking_compliance_flags with the right identifiers + reasons.
    expect(insertCalls).toHaveLength(1);
    const call = insertCalls[0]!;
    expect(call.sql).toMatch(/ON CONFLICT \(booking_id, slot_id\) WHERE resolved_at IS NULL DO NOTHING/);
    // params: [booking_id, slot_id, entity_type, entity_id, reasons, trigger]
    expect(call.params[0]).toBe(42);
    expect(call.params[1]).toBe(100);
    expect(call.params[2]).toBe("activity");
    expect(call.params[3]).toBe(55);
    expect(call.params[4]).toEqual(["missing accessibility flag: wheelchair"]);
    expect(call.params[5]).toBe("venue");
  });

  it("flags nothing when the edited venue is still compliant", async () => {
    const { app, insertCalls } = makeApp({
      affected: [
        { booking_id: 42, user_id: 7, slot_id: 100, slot_type: "activity", matched_entity_id: 55 },
      ],
      restrictions: ["wheelchair"],
      // Still provides the accommodation → compliant.
      activity: { accessibility_flags: ["wheelchair"], exposure_tags: [], min_age: null },
    });

    const res = await request(app)
      .post("/tasks/revalidate")
      .set("X-Worker-Token", "test-secret")
      .send({ trigger: "venue", entityType: "activity", entityId: 55 });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, checked: 1, flagged: 0 });
    expect(insertCalls).toHaveLength(0);
  });

  it("ignores past/cancelled/unmatched bookings — the resolver SQL carries the guards", async () => {
    // The real filter lives in SQL (status + date + matched_entity_id); a past or
    // cancelled or not-yet-matched booking simply isn't returned by the resolver.
    const { app, affectedSql, insertCalls } = makeApp({ affected: [] });

    const res = await request(app)
      .post("/tasks/revalidate")
      .set("X-Worker-Token", "test-secret")
      .send({ trigger: "venue", entityType: "restaurant", entityId: 9 });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, checked: 0, flagged: 0 });
    expect(insertCalls).toHaveLength(0);

    // Assert the resolver only ever considers future, still-honorable bookings.
    expect(affectedSql).toHaveLength(1);
    const sql = affectedSql[0]!;
    expect(sql).toContain(
      "status IN ('awaiting_approval','approved','contacting','confirmed','day_of')"
    );
    expect(sql).toContain("b.date >= current_date");
  });

  it("does not double-flag: an existing open flag (ON CONFLICT) is not re-counted", async () => {
    const { app, insertCalls } = makeApp({
      affected: [
        { booking_id: 42, user_id: 7, slot_id: 100, slot_type: "restaurant", matched_entity_id: 88 },
      ],
      restrictions: ["vegetarian"],
      restaurant: { accessibility_flags: [], dietary_options: [], min_age: null },
      insertReturnsRow: false, // partial-unique index already has an open flag
    });

    const res = await request(app)
      .post("/tasks/revalidate")
      .set("X-Worker-Token", "test-secret")
      .send({ trigger: "venue", entityType: "restaurant", entityId: 88 });

    expect(res.status).toBe(200);
    // checked still 1 (it re-evaluated), but no NEW flag counted.
    expect(res.body).toMatchObject({ ok: true, checked: 1, flagged: 0 });
    expect(insertCalls).toHaveLength(1); // INSERT still attempted, ON CONFLICT no-op
  });
});

describe("POST /tasks/revalidate — user trigger", () => {
  it("checks every matched slot of the user's future bookings", async () => {
    const { app, insertCalls } = makeApp({
      affected: [
        { booking_id: 1, user_id: 3, slot_id: 10, slot_type: "activity", matched_entity_id: 200 },
        { booking_id: 1, user_id: 3, slot_id: 11, slot_type: "restaurant", matched_entity_id: 300 },
      ],
      // User just added a dietary requirement the matched restaurant can't meet.
      cuisineBlocklist: [],
      restrictions: ["vegetarian"],
      activity: { accessibility_flags: [], exposure_tags: [], min_age: null },
      restaurant: { accessibility_flags: [], dietary_options: [], min_age: null },
      insertReturnsRow: true,
    });

    const res = await request(app)
      .post("/tasks/revalidate")
      .set("X-Worker-Token", "test-secret")
      .send({ trigger: "user", userId: 3 });

    expect(res.status).toBe(200);
    // Both slots evaluated; only the restaurant (missing vegetarian) flags.
    expect(res.body).toMatchObject({ ok: true, checked: 2, flagged: 1 });
    expect(insertCalls).toHaveLength(1);
    expect(insertCalls[0]!.params[2]).toBe("restaurant");
    expect(insertCalls[0]!.params[5]).toBe("user");
    expect(insertCalls[0]!.params[4]).toEqual(["missing dietary option: vegetarian"]);
  });
});
