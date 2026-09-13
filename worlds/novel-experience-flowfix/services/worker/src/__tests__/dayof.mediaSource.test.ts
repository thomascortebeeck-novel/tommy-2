/**
 * Day-of sweep: `media_source` resolution (NOVA-315).
 *
 * `media_source` is the structural twin of `directions_target` — resolved
 * per booking in the day-of sweep only (services/worker/src/app.ts). The
 * reply-engine (flowEngine.ts) never sees it. Mirrors the Flows v2 harness
 * in app.test.ts (mocked @novel/db, drives POST /tasks/dayof end to end).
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

const BOOKING_DATE = "2026-07-03";
const ASOF = `${BOOKING_DATE}T10:00:00.000Z`;
const FAMILY = "fb111100-0000-4000-8000-000000000001";
const NODE_A = "bbbb0000-0000-4000-8000-000000000001";
const NODE_B = "bbbb0000-0000-4000-8000-000000000002";

type SlotRow = {
  slot_type: string;
  confirmed_time: string | null;
  name: string | null;
  address: string | null;
  duration_min: number | null;
  fun_fact: string | null;
  image_url: string | null;
};

// Activity-first ordering (both confirmed_time null → legacy activity-before-
// restaurant tiebreak): orderedLegs[0] = activity, orderedLegs[1] = restaurant.
const ACTIVITY_SLOT: SlotRow = { slot_type: "activity", confirmed_time: null, name: "Keramiekstudio", address: "Nationalestraat 5, Antwerp", duration_min: 90, fun_fact: null, image_url: "https://x/a.jpg" };
const RESTAURANT_SLOT: SlotRow = { slot_type: "restaurant", confirmed_time: null, name: "Brasserie Antwerpen", address: "Groenplaats 1, Antwerp", duration_min: null, fun_fact: null, image_url: "https://x/b.jpg" };
const DEFAULT_SLOTS: SlotRow[] = [ACTIVITY_SLOT, RESTAURANT_SLOT];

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

function makeSeqApp(opts: { slots?: SlotRow[]; flowNodes?: Record<string, unknown>[] } = {}) {
  const { slots = DEFAULT_SLOTS, flowNodes } = opts;
  const insertedSteps: string[] = [];
  const insertedBodies = new Map<string, string>();
  const insertedMedia = new Map<string, [unknown, unknown]>();

  const dbQuery = vi.fn().mockImplementation(async (sql: string) => {
    if (sql.includes("FROM bookings") && sql.includes("status IN")) {
      return {
        rows: [{
          booking_id: 42,
          user_id: 7,
          date: BOOKING_DATE,
          start_time_pref: "20:00",
          status: "confirmed",
          language: "nl",
          dayof_plan: null,
          theme_id: null,
          first_name: "Sam",
          phone: "+32470000001",
        }],
      };
    }
    if (sql.includes("FROM booking_slots") && sql.includes("LEFT JOIN activities")) {
      return { rows: slots };
    }
    if (sql.includes("user_channel_prefs")) {
      return { rows: [{ whatsapp_enabled: true }] };
    }
    if (sql.includes("FROM whatsapp_flows")) {
      return {
        rows: flowNodes
          ? [{ id: "fb100000-0000-4000-8000-000000000001", family_id: FAMILY }]
          : [],
      };
    }
    if (sql.includes("FROM whatsapp_flow_nodes")) {
      return { rows: flowNodes ?? [] };
    }
    if (sql.includes("INSERT INTO whatsapp_messages")) return { rows: [] };
    return { rows: [] };
  });

  const dbWithTransaction = vi.fn().mockImplementation(async (fn) => {
    const client = {
      query: vi.fn().mockImplementation(async (sql: string, params?: unknown[]) => {
        if (sql.includes("FOR UPDATE")) return { rows: [{ status: "confirmed" }] };
        if (sql.includes("FROM billing_ledger")) return { rows: [] };
        if (sql.includes("SELECT step_key FROM whatsapp_messages")) return { rows: [] };
        if (sql.includes("INSERT INTO whatsapp_messages") && params) {
          const stepKey = params[2] as string;
          insertedSteps.push(stepKey);
          insertedBodies.set(stepKey, params[3] as string);
          insertedMedia.set(stepKey, [params[6] ?? null, params[7] ?? null]);
          return { rows: [] };
        }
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
  });
  return { app, insertedSteps, insertedBodies, insertedMedia };
}

describe("POST /tasks/dayof — media_source resolution (NOVA-315)", () => {
  it("'first_venue': image-only node (no body) resolves to the first leg venue's image", async () => {
    const { app, insertedMedia, insertedBodies } = makeSeqApp({
      flowNodes: [
        flowNode({ id: NODE_A, media_source: "first_venue", content_nl: "", content_en: "" }),
      ],
    });
    const res = await request(app)
      .post("/tasks/dayof")
      .set("X-Worker-Token", "test-secret")
      .send({ asOf: ASOF });

    expect(res.status).toBe(200);
    expect(res.body.flowMessages).toBe(1);
    const key = `flow:${FAMILY}:${NODE_A}`;
    expect(insertedMedia.get(key)).toEqual(["https://x/a.jpg", "image/jpeg"]);
    expect(insertedBodies.get(key)).toBe(""); // image-only: no caption text
  });

  it("'next_venue': resolves to the node's own leg venue image", async () => {
    const { app, insertedMedia } = makeSeqApp({
      flowNodes: [
        flowNode({
          id: NODE_B,
          step_order: 1,
          segment: "during_restaurant",
          offset_min: 20,
          media_source: "next_venue",
          content_nl: "",
          content_en: "",
        }),
      ],
    });
    const res = await request(app)
      .post("/tasks/dayof")
      .set("X-Worker-Token", "test-secret")
      .send({ asOf: ASOF });

    expect(res.status).toBe(200);
    expect(res.body.flowMessages).toBe(1);
    // during_restaurant → the node's own leg is the restaurant (orderedLegs[1]).
    expect(insertedMedia.get(`flow:${FAMILY}:${NODE_B}`)).toEqual(["https://x/b.jpg", "image/jpeg"]);
  });

  it("a dynamic image wins over any static node media_asset", async () => {
    const { app, insertedMedia } = makeSeqApp({
      flowNodes: [
        flowNode({
          id: NODE_A,
          media_source: "first_venue",
          content_nl: "",
          content_en: "",
          media_url: "https://x/static-asset.jpg",
          media_mime: "image/png",
        }),
      ],
    });
    const res = await request(app)
      .post("/tasks/dayof")
      .set("X-Worker-Token", "test-secret")
      .send({ asOf: ASOF });

    expect(res.status).toBe(200);
    expect(insertedMedia.get(`flow:${FAMILY}:${NODE_A}`)).toEqual(["https://x/a.jpg", "image/jpeg"]);
  });

  it("empty-image fallback WITH body text: inserts a normal text row (media null)", async () => {
    const { app, insertedMedia, insertedBodies, insertedSteps } = makeSeqApp({
      slots: [
        { ...ACTIVITY_SLOT, image_url: null },
        RESTAURANT_SLOT,
      ],
      flowNodes: [
        flowNode({ id: NODE_A, media_source: "first_venue", content_nl: "Kijkje!", content_en: "Peek!" }),
      ],
    });
    const res = await request(app)
      .post("/tasks/dayof")
      .set("X-Worker-Token", "test-secret")
      .send({ asOf: ASOF });

    expect(res.status).toBe(200);
    const key = `flow:${FAMILY}:${NODE_A}`;
    expect(insertedSteps).toContain(key);
    expect(insertedBodies.get(key)).toBe("Kijkje!");
    expect(insertedMedia.get(key)).toEqual([null, null]);
  });

  it("empty-image fallback with a static media_asset AND no body text: sends via the static fallback (not skipped)", async () => {
    const { app, insertedMedia, insertedBodies, insertedSteps } = makeSeqApp({
      slots: [
        { ...ACTIVITY_SLOT, image_url: null },
        RESTAURANT_SLOT,
      ],
      flowNodes: [
        flowNode({
          id: NODE_A,
          media_source: "first_venue",
          content_nl: "",
          content_en: "",
          media_url: "https://x/static-asset.jpg",
          media_mime: "image/png",
        }),
      ],
    });
    const res = await request(app)
      .post("/tasks/dayof")
      .set("X-Worker-Token", "test-secret")
      .send({ asOf: ASOF });

    expect(res.status).toBe(200);
    const key = `flow:${FAMILY}:${NODE_A}`;
    expect(insertedSteps).toContain(key);
    expect(res.body.flowMessages).toBe(1);
    expect(insertedMedia.get(key)).toEqual(["https://x/static-asset.jpg", "image/png"]);
    expect(insertedBodies.get(key)).toBe("");
  });

  it("empty-image fallback with NO body text: skips the node entirely (no row)", async () => {
    const { app, insertedSteps } = makeSeqApp({
      slots: [
        { ...ACTIVITY_SLOT, image_url: null },
        RESTAURANT_SLOT,
      ],
      flowNodes: [
        flowNode({ id: NODE_A, media_source: "first_venue", content_nl: "", content_en: "" }),
      ],
    });
    const res = await request(app)
      .post("/tasks/dayof")
      .set("X-Worker-Token", "test-secret")
      .send({ asOf: ASOF });

    expect(res.status).toBe(200);
    expect(res.body.flowMessages).toBe(0);
    expect(insertedSteps).toHaveLength(0);
  });
});

describe("scheduleMessage wiring — dayof media_source flow node", () => {
  it("schedules the media-step site with step.scheduledFor", async () => {
    const { scheduleMessage } = await import("@novel/scheduling");

    // Same "first_venue" image-only scenario as the first test above, but
    // with a local dbWithTransaction mock — copied from this file's shared
    // makeSeqApp idiom — so the whatsapp_messages INSERT ... RETURNING id
    // returns a row (the shared factory returns { rows: [] }, which is fine
    // for its own insertedSteps/insertedBodies/insertedMedia assertions but
    // leaves scheduleMessage's rows[0] guard false here). The INSERT's own
    // scheduled_for param (params[5], the ISO string of step.scheduledFor)
    // is captured so the assertion checks scheduleMessage got that exact
    // instant, not an immediate `new Date()`.
    const insertedSteps: string[] = [];
    const insertedScheduledFor = new Map<string, string>();

    const dbQuery = vi.fn().mockImplementation(async (sql: string) => {
      if (sql.includes("FROM bookings") && sql.includes("status IN")) {
        return {
          rows: [{
            booking_id: 42,
            user_id: 7,
            date: BOOKING_DATE,
            start_time_pref: "20:00",
            status: "confirmed",
            language: "nl",
            dayof_plan: null,
            theme_id: null,
            first_name: "Sam",
            phone: "+32470000001",
          }],
        };
      }
      if (sql.includes("FROM booking_slots") && sql.includes("LEFT JOIN activities")) {
        return { rows: DEFAULT_SLOTS };
      }
      if (sql.includes("user_channel_prefs")) return { rows: [{ whatsapp_enabled: true }] };
      if (sql.includes("FROM whatsapp_flows")) {
        return { rows: [{ id: "fb100000-0000-4000-8000-000000000001", family_id: FAMILY }] };
      }
      if (sql.includes("FROM whatsapp_flow_nodes")) {
        return { rows: [flowNode({ id: NODE_A, media_source: "first_venue", content_nl: "", content_en: "" })] };
      }
      if (sql.includes("INSERT INTO whatsapp_messages")) return { rows: [] };
      return { rows: [] };
    });

    const dbWithTransaction = vi.fn().mockImplementation(async (fn) => {
      const client = {
        query: vi.fn().mockImplementation(async (sql: string, params?: unknown[]) => {
          if (sql.includes("FOR UPDATE")) return { rows: [{ status: "confirmed" }] };
          if (sql.includes("FROM billing_ledger")) return { rows: [] };
          if (sql.includes("SELECT step_key FROM whatsapp_messages")) return { rows: [] };
          if (sql.includes("INSERT INTO whatsapp_messages") && params) {
            const stepKey = params[2] as string;
            insertedSteps.push(stepKey);
            insertedScheduledFor.set(stepKey, params[5] as string);
            return { rows: [{ id: 619 }] };
          }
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
    });

    const res = await request(app)
      .post("/tasks/dayof")
      .set("X-Worker-Token", "test-secret")
      .send({ asOf: ASOF });

    expect(res.status).toBe(200);
    expect(res.body.flowMessages).toBe(1);

    const key = `flow:${FAMILY}:${NODE_A}`;
    const scheduledForIso = insertedScheduledFor.get(key);
    expect(scheduledForIso).toBeDefined();
    expect(scheduleMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        channel: "whatsapp",
        messageId: 619,
        scheduledFor: new Date(scheduledForIso!),
      })
    );
  });
});
