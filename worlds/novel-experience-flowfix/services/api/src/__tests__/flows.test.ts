/**
 * Admin flows router tests — the append-only re-version transaction is the
 * highest-risk logic in this service (review 2026-07-10): the deactivate-first
 * ordering is the only thing keeping the one-active-custom-template partial
 * index satisfied, and family_id carry-over is what keeps "played before",
 * aggregates and media attached across versions.
 * No live Postgres — @novel/db is fully mocked.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";
import { createApp } from "../app.js";

// ─── Mock @novel/db ────────────────────────────────────────────────────────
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

vi.mock("../lib/notifySlack.js", () => ({ notifySlack: vi.fn().mockResolvedValue(undefined) }));

import { query, withTransaction } from "@novel/db";
import { notifySlack } from "../lib/notifySlack.js";
const mockQuery = query as ReturnType<typeof vi.fn>;
const mockWithTransaction = withTransaction as ReturnType<typeof vi.fn>;
const mockNotify = notifySlack as ReturnType<typeof vi.fn>;

const mockClient = { query: vi.fn() };

const stubVerify = vi.fn().mockResolvedValue({ uid: "admin-uid" });
const app = createApp({
  verifyToken: stubVerify,
  dispatch: vi.fn(),
  adminUids: ["admin-uid"],
});
const adminAuth = { Authorization: "Bearer tok" };

const FLOW_ID = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const FAMILY_ID = "11111111-2222-4333-8444-555555555555";

/** Minimal valid two-node game flow: buttons step routing to a message step. */
const GAME_NODES = [
  {
    stepOrder: 1,
    type: "buttons",
    contentNl: "Zin in een spelletje?",
    contentEn: "Up for a game?",
    buttons: [
      { id: "g_yes", titleNl: "Ja!", titleEn: "Yes!", sentiment: "positive" },
      { id: "g_no", titleNl: "Nee", titleEn: "No", sentiment: "negative" },
    ],
    nextRules: [
      { condition: "button_id", match: "g_yes", nextStepOrder: 2 },
      { condition: "button_id", match: "g_no", nextStepOrder: null },
    ],
  },
  {
    stepOrder: 2,
    type: "message",
    contentNl: "Veel plezier!",
    contentEn: "Have fun!",
    nextRules: [{ condition: "default", match: null, nextStepOrder: null }],
  },
];

const GAME_PROFILE = {
  axisActiveCalm: 0.1,
  axisHandsonSpectator: 0.2,
  axisNoveltyComfort: 0.3,
  axisHeadySensory: -0.1,
  axisLivelyIntimate: 0.2,
  timingTags: ["between"],
  priority: 6,
  gameType: "this_or_that",
};

beforeEach(() => {
  vi.clearAllMocks();
  stubVerify.mockResolvedValue({ uid: "admin-uid" });
  mockClient.query.mockResolvedValue({ rows: [], rowCount: 1 });
  mockWithTransaction.mockImplementation((fn: (c: typeof mockClient) => Promise<unknown>) => fn(mockClient));
});

// ─── Auth guard ────────────────────────────────────────────────────────────

describe("Auth guard on /admin/flows", () => {
  it("401 when no token", async () => {
    const res = await request(app).get("/admin/flows");
    expect(res.status).toBe(401);
  });

  it("403 when not admin", async () => {
    stubVerify.mockResolvedValue({ uid: "someone-else" });
    const res = await request(app).get("/admin/flows").set(adminAuth);
    expect(res.status).toBe(403);
  });
});

// ─── GET /admin/flows/:id ──────────────────────────────────────────────────

describe("GET /admin/flows/:id", () => {
  it("exposes camelCase revealTime (regression: the snake-only spread made every edit silently reset day-of flows to 09:00)", async () => {
    mockQuery
      .mockResolvedValueOnce({
        rows: [{
          id: FLOW_ID, name: "Halloween story", trigger: "adhoc", active: true,
          kind: "dayof_theme", theme_id: "9", family_id: FAMILY_ID,
          reveal_time: "16:00", custom_shape: null, audience_type: "couple",
          occasion_id: 3, created_at: "2026-07-22",
        }],
        rowCount: 1,
      })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 }); // nodes

    const res = await request(app).get(`/admin/flows/${FLOW_ID}`).set(adminAuth);

    expect(res.status).toBe(200);
    expect(res.body.flow.revealTime).toBe("16:00");
    expect(res.body.flow.audience_type).toBe("couple");
    expect(res.body.flow.occasion_id).toBe(3);
  });
});

// ─── POST /admin/flows ─────────────────────────────────────────────────────

describe("POST /admin/flows", () => {
  it("creates flow + profile + nodes in ONE transaction; new flow starts its own family", async () => {
    const res = await request(app)
      .post("/admin/flows")
      .set(adminAuth)
      .send({ name: "Dit of dat", trigger: "adhoc", kind: "game", gameProfile: GAME_PROFILE, nodes: GAME_NODES });

    expect(res.status).toBe(201);
    expect(mockWithTransaction).toHaveBeenCalledTimes(1);

    const calls = mockClient.query.mock.calls as [string, unknown[]][];
    const flowInsert = calls.find(([sql]) => sql.includes("INSERT INTO whatsapp_flows"));
    expect(flowInsert).toBeDefined();
    const [, flowParams] = flowInsert!;
    // family_id defaults to the flow's own id — a new family.
    expect(flowParams[6]).toBe(flowParams[0]);

    // Game profile stored inside the same transaction.
    expect(calls.some(([sql]) => sql.includes("INSERT INTO game_profiles"))).toBe(true);

    // stepOrder-based routing is remapped onto generated node UUIDs.
    const nodeInserts = calls.filter(([sql]) => sql.includes("INSERT INTO whatsapp_flow_nodes"));
    expect(nodeInserts).toHaveLength(2);
    const [, n1Params] = nodeInserts[0]!;
    const [, n2Params] = nodeInserts[1]!;
    const n1Rules = JSON.parse(n1Params[7] as string) as { match: string | null; next_node_id: string | null }[];
    expect(n1Rules.find((r) => r.match === "g_yes")?.next_node_id).toBe(n2Params[0]);
    expect(n1Rules.find((r) => r.match === "g_no")?.next_node_id).toBeNull();
  });

  it("maps the one-active-custom-template unique violation to 409, not 500", async () => {
    const err = Object.assign(new Error("duplicate key"), { constraint: "uq_one_active_dayof_custom_shape" });
    mockWithTransaction.mockRejectedValueOnce(err);

    const res = await request(app)
      .post("/admin/flows")
      .set(adminAuth)
      .send({
        name: "Second template",
        trigger: "adhoc",
        kind: "dayof_custom",
        customShape: "activity_restaurant",
        nodes: [{ ...GAME_NODES[1], segment: "reveal" }],
      });

    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({ error: "custom_template_already_active" });
  });

  it("422 when a day-of flow node is missing its segment (kind rules)", async () => {
    const res = await request(app)
      .post("/admin/flows")
      .set(adminAuth)
      .send({ name: "Broken day-of", trigger: "adhoc", kind: "dayof_custom", nodes: [GAME_NODES[1]] });

    expect(res.status).toBe(422);
    expect(res.body.error).toBe("validation");
    expect(mockWithTransaction).not.toHaveBeenCalled();
  });

  // NOVA-315: mediaSource is the structural twin of directionsTarget.
  it("persists mediaSource on a node", async () => {
    const res = await request(app)
      .post("/admin/flows")
      .set(adminAuth)
      .send({
        name: "Dit of dat",
        trigger: "adhoc",
        kind: "game",
        gameProfile: GAME_PROFILE,
        nodes: [{ ...GAME_NODES[0], mediaSource: "first_venue" }, GAME_NODES[1]],
      });

    expect(res.status).toBe(201);
    const calls = mockClient.query.mock.calls as [string, unknown[]][];
    const nodeInserts = calls.filter(([sql]) => sql.includes("INSERT INTO whatsapp_flow_nodes"));
    const [, n1Params] = nodeInserts[0]!;
    expect(nodeInserts[0]![0]).toContain("media_source");
    expect(n1Params[16]).toBe("first_venue");
  });

  it("422 when mediaSource is not a valid enum value", async () => {
    const res = await request(app)
      .post("/admin/flows")
      .set(adminAuth)
      .send({
        name: "Bad media source",
        trigger: "adhoc",
        kind: "game",
        gameProfile: GAME_PROFILE,
        nodes: [{ ...GAME_NODES[0], mediaSource: "foo" }, GAME_NODES[1]],
      });

    expect(res.status).toBe(422);
    expect(res.body.error).toBe("validation");
    expect(mockWithTransaction).not.toHaveBeenCalled();
  });
});

// ─── PATCH /admin/flows/:id — re-version path ──────────────────────────────

describe("PATCH /admin/flows/:id with nodes (append-only re-version)", () => {
  function stubExistingFlow(kind = "game") {
    // 1st query(): load the existing flow row.
    mockQuery.mockResolvedValueOnce({
      rows: [{
        id: FLOW_ID, name: "Old name", trigger: "adhoc", active: true,
        kind, theme_id: null, family_id: FAMILY_ID,
      }],
      rowCount: 1,
    });
  }

  it("deactivates the old version FIRST, inherits family_id and copies the game profile", async () => {
    stubExistingFlow("game");
    // 2nd query(): loadGameProfile for the copy-forward.
    mockQuery.mockResolvedValueOnce({
      rows: [{
        axis_active_calm: "0.10", axis_handson_spectator: "0.20", axis_novelty_comfort: "0.30",
        axis_heady_sensory: "-0.10", axis_lively_intimate: "0.20",
        timing_tags: ["between"], priority: 6,
        attached_activity_id: null, attached_restaurant_id: null, game_type: "this_or_that",
      }],
      rowCount: 1,
    });

    const res = await request(app)
      .patch(`/admin/flows/${FLOW_ID}`)
      .set(adminAuth)
      .send({ nodes: GAME_NODES });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, versioned: true });
    expect(res.body.flowId).not.toBe(FLOW_ID);

    const calls = mockClient.query.mock.calls as [string, unknown[]][];
    const deactivateIdx = calls.findIndex(([sql]) => sql.includes("SET active = false"));
    const insertIdx = calls.findIndex(([sql]) => sql.includes("INSERT INTO whatsapp_flows"));
    // The partial unique index must never see two active dayof_custom rows
    // mid-transaction: deactivate strictly before the new insert.
    expect(deactivateIdx).toBeGreaterThanOrEqual(0);
    expect(insertIdx).toBeGreaterThan(deactivateIdx);
    expect(calls[deactivateIdx]![1]).toEqual([FLOW_ID]);

    // family_id carried over from the old version — NOT a fresh family.
    const [, insertParams] = calls[insertIdx]!;
    expect(insertParams[6]).toBe(FAMILY_ID);

    // Game profile copied forward onto the new version.
    const profileInsert = calls.find(([sql]) => sql.includes("INSERT INTO game_profiles"));
    expect(profileInsert).toBeDefined();
    expect((profileInsert![1] as unknown[])[10]).toBe("this_or_that");
  });

  it("bubbles a mid-transaction failure (500) without reporting a version", async () => {
    stubExistingFlow("game");
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 }); // no profile
    mockClient.query.mockImplementation(async (sql: string) => {
      if (sql.includes("INSERT INTO whatsapp_flows")) throw new Error("boom");
      return { rows: [], rowCount: 1 };
    });
    // Real withTransaction rolls back — the route must surface the error, and
    // the rollback (Postgres semantics) leaves the old version active.
    const res = await request(app)
      .patch(`/admin/flows/${FLOW_ID}`)
      .set(adminAuth)
      .send({ nodes: GAME_NODES });

    expect(res.status).toBe(500);
    expect(mockNotify).not.toHaveBeenCalledWith("admin/flows", "flow re-versioned", expect.anything());
  });

  it("422 when nodes violate the EXISTING flow's kind rules (game flow given segments)", async () => {
    stubExistingFlow("game");
    const res = await request(app)
      .patch(`/admin/flows/${FLOW_ID}`)
      .set(adminAuth)
      .send({ nodes: [{ ...GAME_NODES[1], segment: "reveal" }] });

    expect(res.status).toBe(422);
    expect(mockWithTransaction).not.toHaveBeenCalled();
  });

  it("404 for an unknown flow id", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 });
    const res = await request(app)
      .patch(`/admin/flows/${FLOW_ID}`)
      .set(adminAuth)
      .send({ nodes: GAME_NODES });
    expect(res.status).toBe(404);
  });

  it("persists mediaSource on a re-versioned node", async () => {
    stubExistingFlow("game");
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 }); // no profile

    const res = await request(app)
      .patch(`/admin/flows/${FLOW_ID}`)
      .set(adminAuth)
      .send({ nodes: [{ ...GAME_NODES[0], mediaSource: "next_venue" }, GAME_NODES[1]] });

    expect(res.status).toBe(200);
    const calls = mockClient.query.mock.calls as [string, unknown[]][];
    const nodeInserts = calls.filter(([sql]) => sql.includes("INSERT INTO whatsapp_flow_nodes"));
    const [, n1Params] = nodeInserts[0]!;
    expect(n1Params[16]).toBe("next_venue");
  });

  it("metadata-only PATCH updates in place — no new version, no transaction", async () => {
    stubExistingFlow("game");
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 1 }); // UPDATE
    const res = await request(app)
      .patch(`/admin/flows/${FLOW_ID}`)
      .set(adminAuth)
      .send({ name: "Renamed", active: false });

    expect(res.status).toBe(200);
    expect(res.body.versioned).toBe(false);
    expect(mockWithTransaction).not.toHaveBeenCalled();
  });
});
