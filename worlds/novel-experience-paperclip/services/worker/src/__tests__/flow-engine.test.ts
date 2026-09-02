/**
 * Unit tests for the WhatsApp flow engine — NOVA-299.
 * No Postgres, no network — all deps are mocked.
 */
import { describe, it, expect, vi } from "vitest";
import {
  checkSurpriseSafe,
  validateNodeSurpriseSafe,
  resolveNextNodeId,
  startFlow,
  advanceFlow,
  bumpRevealStep,
  type FlowNode,
  type FlowState,
  type BookingVenues,
  type NextRule,
  type FlowEngineDeps,
} from "../flow-engine.js";

// ── Fixtures ──────────────────────────────────────────────────────────────────

const VENUES: BookingVenues = {
  activity_name: "Rock Circus",
  restaurant_name: "Brasserie Appelmans",
};

function makeNode(overrides: Partial<FlowNode> = {}): FlowNode {
  return {
    id: "node-1",
    flow_id: "flow-1",
    step_order: 1,
    type: "message",
    content_nl: "Hoi! Jouw avond begint zo.",
    content_en: "Hey! Your evening starts soon.",
    buttons: null,
    next_rules: [{ condition: "default", match: null, next_node_id: "node-2" }],
    delay_seconds: null,
    ...overrides,
  };
}

function makeState(overrides: Partial<FlowState> = {}): FlowState {
  return {
    id: "state-uuid-1",
    booking_id: 42,
    flow_id: "flow-1",
    from_phone: "+32495000000",
    current_node_id: "node-1",
    status: "active",
    reveal_step: 0,
    ...overrides,
  };
}

function makeDeps(
  overrides: Partial<FlowEngineDeps> & {
    dbRows?: Record<string, unknown>[];
    txRows?: Record<string, unknown>[];
  } = {}
): FlowEngineDeps {
  const { dbRows = [], txRows = [], ...rest } = overrides;
  const dbQuery = vi.fn().mockResolvedValue({ rows: dbRows });
  const txClient = { query: vi.fn().mockResolvedValue({ rows: txRows }) };
  const dbWithTransaction = vi.fn().mockImplementation(async (fn: (c: typeof txClient) => Promise<unknown>) => fn(txClient));
  return {
    dbQuery,
    dbWithTransaction,
    sendWhatsApp: vi.fn().mockResolvedValue("wamid.test"),
    notifySlack: vi.fn().mockResolvedValue(undefined),
    ...rest,
  };
}

// ── checkSurpriseSafe ─────────────────────────────────────────────────────────

describe("checkSurpriseSafe", () => {
  it("returns null when content has no venue names", () => {
    expect(
      checkSurpriseSafe("Jouw avond is bijna begonnen!", VENUES, 0)
    ).toBeNull();
  });

  it("blocks activity name at reveal_step 0", () => {
    expect(
      checkSurpriseSafe("Je bezoekt vanavond Rock Circus.", VENUES, 0)
    ).toBe("Rock Circus");
  });

  it("blocks restaurant name at reveal_step 0", () => {
    expect(
      checkSurpriseSafe("Daarna eten bij Brasserie Appelmans.", VENUES, 0)
    ).toBe("Brasserie Appelmans");
  });

  it("allows activity name at reveal_step 1", () => {
    expect(
      checkSurpriseSafe("Je bezoekt Rock Circus — geniet ervan!", VENUES, 1)
    ).toBeNull();
  });

  it("still blocks restaurant name at reveal_step 1", () => {
    expect(
      checkSurpriseSafe("Daarna Brasserie Appelmans.", VENUES, 1)
    ).toBe("Brasserie Appelmans");
  });

  it("allows both venue names at reveal_step 2", () => {
    expect(
      checkSurpriseSafe("Rock Circus, dan Brasserie Appelmans.", VENUES, 2)
    ).toBeNull();
  });

  it("is case-insensitive", () => {
    expect(
      checkSurpriseSafe("ROCK CIRCUS tonight!", VENUES, 0)
    ).toBe("Rock Circus");
  });

  it("returns null when venues are null (no slots matched yet)", () => {
    expect(
      checkSurpriseSafe("A surprise awaits!", { activity_name: null, restaurant_name: null }, 0)
    ).toBeNull();
  });

  // reveal_step is positional (first leg = 1, second = 2); the guardrail must
  // follow leg order, not slot type. Regression: restaurant-first and
  // restaurant-only evenings never got their morning reveal.
  describe("leg-order awareness (restaurant-first / single-leg)", () => {
    const RESTAURANT_FIRST: BookingVenues = { ...VENUES, first_slot_type: "restaurant" };

    it("restaurant-first: allows restaurant name at reveal_step 1", () => {
      expect(
        checkSurpriseSafe("Vanavond eten bij Brasserie Appelmans.", RESTAURANT_FIRST, 1)
      ).toBeNull();
    });

    it("restaurant-first: still blocks activity name at reveal_step 1", () => {
      expect(
        checkSurpriseSafe("Daarna Rock Circus.", RESTAURANT_FIRST, 1)
      ).toBe("Rock Circus");
    });

    it("restaurant-first: blocks both at reveal_step 0", () => {
      expect(checkSurpriseSafe("Brasserie Appelmans", RESTAURANT_FIRST, 0)).toBe("Brasserie Appelmans");
      expect(checkSurpriseSafe("Rock Circus", RESTAURANT_FIRST, 0)).toBe("Rock Circus");
    });

    it("restaurant-only without hint: infers restaurant unlocks at step 1", () => {
      expect(
        checkSurpriseSafe(
          "Tafel bij Brasserie Appelmans staat klaar.",
          { activity_name: null, restaurant_name: "Brasserie Appelmans" },
          1
        )
      ).toBeNull();
    });

    it("activity-only without hint: activity unlocks at step 1 (unchanged)", () => {
      expect(
        checkSurpriseSafe(
          "Rock Circus wacht op jullie.",
          { activity_name: "Rock Circus", restaurant_name: null },
          1
        )
      ).toBeNull();
    });

    it("two-leg without hint: legacy activity-first behavior is preserved", () => {
      expect(checkSurpriseSafe("Daarna Brasserie Appelmans.", VENUES, 1)).toBe("Brasserie Appelmans");
      expect(checkSurpriseSafe("Rock Circus vanavond.", VENUES, 1)).toBeNull();
    });
  });
});

// ── validateNodeSurpriseSafe ──────────────────────────────────────────────────

describe("validateNodeSurpriseSafe", () => {
  it("does not throw for safe content at reveal_step 0", () => {
    const node = makeNode({ content_nl: "Vanavond is het zover!", content_en: "Tonight is the night!" });
    expect(() => validateNodeSurpriseSafe(node, VENUES, 0)).not.toThrow();
  });

  it("throws when NL content leaks the restaurant before reveal", () => {
    const node = makeNode({
      content_nl: "Je eet bij Brasserie Appelmans.",
      content_en: "Your evening is a surprise.",
    });
    expect(() => validateNodeSurpriseSafe(node, VENUES, 1)).toThrow(
      /Surprise-safety violation/
    );
  });

  it("throws when EN content leaks the activity before reveal", () => {
    const node = makeNode({
      content_nl: "Vanavond is het zover!",
      content_en: "You are going to Rock Circus!",
    });
    expect(() => validateNodeSurpriseSafe(node, VENUES, 0)).toThrow(
      /Rock Circus/
    );
  });

  it("does not throw for null content fields", () => {
    const node = makeNode({ content_nl: null, content_en: null });
    expect(() => validateNodeSurpriseSafe(node, VENUES, 0)).not.toThrow();
  });
});

// ── resolveNextNodeId ─────────────────────────────────────────────────────────

describe("resolveNextNodeId", () => {
  const rules: NextRule[] = [
    { condition: "button_id", match: "yes", next_node_id: "node-yes" },
    { condition: "button_id", match: "no", next_node_id: "node-no" },
    { condition: "keyword", match: "stop", next_node_id: null },
    { condition: "default", match: null, next_node_id: "node-default" },
  ];

  it("matches button_id first", () => {
    expect(resolveNextNodeId(rules, "yes", undefined)).toBe("node-yes");
  });

  it("matches 'no' button", () => {
    expect(resolveNextNodeId(rules, "no", undefined)).toBe("node-no");
  });

  it("matches keyword (case-insensitive)", () => {
    expect(resolveNextNodeId(rules, null, "STOP")).toBeNull();
  });

  it("falls back to default when no button/keyword matches", () => {
    expect(resolveNextNodeId(rules, null, undefined)).toBe("node-default");
  });

  it("returns undefined when no rule matches and no default", () => {
    const noDefaultRules: NextRule[] = [
      { condition: "button_id", match: "yes", next_node_id: "node-yes" },
    ];
    expect(resolveNextNodeId(noDefaultRules, "nope", undefined)).toBeUndefined();
  });

  it("returns null (end-of-flow) when matched rule has next_node_id=null", () => {
    const endRules: NextRule[] = [
      { condition: "default", match: null, next_node_id: null },
    ];
    expect(resolveNextNodeId(endRules, null, undefined)).toBeNull();
  });
});

// ── startFlow ─────────────────────────────────────────────────────────────────

describe("startFlow", () => {
  const firstNode = makeNode({ id: "node-1", type: "message" });

  it("returns null when flow has no nodes", async () => {
    const deps = makeDeps({ dbRows: [] });
    const result = await startFlow(deps, {
      bookingId: 42,
      flowId: "flow-1",
      toPhone: "+32495000000",
      lang: "nl",
      venues: VENUES,
    });
    expect(result).toBeNull();
  });

  it("returns null when state row already exists (idempotent)", async () => {
    const deps = makeDeps({ dbRows: [firstNode as unknown as Record<string, unknown>], txRows: [] }); // INSERT returned no rows
    const result = await startFlow(deps, {
      bookingId: 42,
      flowId: "flow-1",
      toPhone: "+32495000000",
      lang: "nl",
      venues: VENUES,
    });
    expect(result).toBeNull();
  });

  it("creates state and calls sendWhatsApp for a message node", async () => {
    const txRows = [{ id: "state-uuid-1" }];
    const dbQuery = vi.fn().mockResolvedValue({ rows: [firstNode] });
    const txClient = { query: vi.fn().mockResolvedValue({ rows: txRows }) };
    const dbWithTransaction = vi.fn().mockImplementation(async (fn: (c: typeof txClient) => Promise<unknown>) => fn(txClient));
    const sendWhatsApp = vi.fn().mockResolvedValue("wamid.abc");

    const deps: FlowEngineDeps = { dbQuery, dbWithTransaction, sendWhatsApp };
    const result = await startFlow(deps, {
      bookingId: 42,
      flowId: "flow-1",
      toPhone: "+32495000000",
      lang: "nl",
      venues: VENUES,
    });

    expect(result).not.toBeNull();
    expect(result?.stateId).toBe("state-uuid-1");
    expect(result?.sentNodeId).toBe("node-1");
    expect(sendWhatsApp).toHaveBeenCalledWith(
      "+32495000000",
      firstNode.content_nl,
      undefined,
      undefined,
      "nl"
    );
  });

  it("media spoiler gate: pre-reveal media is dropped unless spoiler-safe (Phase 3)", async () => {
    const withMedia = (spoilerSafe: boolean) =>
      makeNode({
        id: "node-m",
        type: "message",
        media_url: "https://x/tease.jpg",
        media_mime: "image/jpeg",
        media_spoiler_safe: spoilerSafe,
      } as Parameters<typeof makeNode>[0]);

    // reveal_step starts at 0 for confirmation-time games.
    for (const [spoilerSafe, expectedMedia] of [
      [false, undefined],
      [true, { url: "https://x/tease.jpg", mime: "image/jpeg" }],
    ] as const) {
      const dbQuery = vi.fn().mockResolvedValue({ rows: [withMedia(spoilerSafe)] });
      const txClient = { query: vi.fn().mockResolvedValue({ rows: [{ id: `st-${spoilerSafe}` }] }) };
      const dbWithTransaction = vi.fn().mockImplementation(async (fn: (c: typeof txClient) => Promise<unknown>) => fn(txClient));
      const sendWhatsApp = vi.fn().mockResolvedValue("wamid.m");
      await startFlow({ dbQuery, dbWithTransaction, sendWhatsApp }, {
        bookingId: 42,
        flowId: "flow-1",
        toPhone: "+32495000000",
        lang: "nl",
        venues: VENUES,
      });
      expect(sendWhatsApp).toHaveBeenCalledWith(
        "+32495000000",
        expect.any(String),
        undefined,
        expectedMedia,
        "nl",
      );
    }
  });

  it("blocks start when first node leaks a venue (surprise-safety)", async () => {
    const badNode = makeNode({
      id: "node-bad",
      content_nl: "Je gaat naar Rock Circus vanavond!",
      content_en: "You are going to Rock Circus!",
    });
    const txRows = [{ id: "state-uuid-1" }];
    const dbQuery = vi.fn().mockResolvedValue({ rows: [badNode] });
    const txClient = { query: vi.fn().mockResolvedValue({ rows: txRows }) };
    const dbWithTransaction = vi.fn().mockImplementation(async (fn: (c: typeof txClient) => Promise<unknown>) => fn(txClient));

    const deps: FlowEngineDeps = {
      dbQuery,
      dbWithTransaction,
      sendWhatsApp: vi.fn(),
    };

    await expect(
      startFlow(deps, {
        bookingId: 42,
        flowId: "flow-1",
        toPhone: "+32495000000",
        lang: "nl",
        venues: VENUES,
      })
    ).rejects.toThrow(/Surprise-safety violation/);
  });

  it("does not call sendWhatsApp for a delay node", async () => {
    const delayNode = makeNode({ id: "node-delay", type: "delay", delay_seconds: 300 });
    const txRows = [{ id: "state-uuid-1" }];
    const dbQuery = vi.fn().mockResolvedValue({ rows: [delayNode] });
    const txClient = { query: vi.fn().mockResolvedValue({ rows: txRows }) };
    const dbWithTransaction = vi.fn().mockImplementation(async (fn: (c: typeof txClient) => Promise<unknown>) => fn(txClient));
    const sendWhatsApp = vi.fn();

    const deps: FlowEngineDeps = { dbQuery, dbWithTransaction, sendWhatsApp };
    const result = await startFlow(deps, {
      bookingId: 42,
      flowId: "flow-1",
      toPhone: "+32495000000",
      lang: "nl",
      venues: VENUES,
    });

    expect(result?.sentNodeId).toBeNull();
    expect(sendWhatsApp).not.toHaveBeenCalled();
  });
});

// ── advanceFlow ───────────────────────────────────────────────────────────────

describe("advanceFlow", () => {
  const state = makeState({ current_node_id: "node-1" });
  const currentNode = makeNode({
    id: "node-1",
    next_rules: [
      { condition: "button_id", match: "yes", next_node_id: "node-yes" },
      { condition: "default", match: null, next_node_id: "node-2" },
    ],
  });
  const nextNode = makeNode({ id: "node-2", content_nl: "Volgende stap!", content_en: "Next step!" });

  it("returns advanced:false when no active state exists", async () => {
    const deps = makeDeps({ dbRows: [] });
    const result = await advanceFlow(deps, {
      bookingId: 42,
      toPhone: "+32495000000",
      lang: "nl",
      venues: VENUES,
    });
    expect(result.advanced).toBe(false);
    expect(result.sentNodeId).toBeNull();
  });

  it("advances to next node on default rule and calls sendWhatsApp", async () => {
    // dbQuery call sequence: 1) load active state, 2) load current node, 3) load next node
    const dbQuery = vi.fn()
      .mockResolvedValueOnce({ rows: [state] })
      .mockResolvedValueOnce({ rows: [currentNode] })
      .mockResolvedValueOnce({ rows: [nextNode] });
    const txClient = { query: vi.fn().mockResolvedValue({ rows: [] }) };
    const dbWithTransaction = vi.fn().mockImplementation(async (fn: (c: typeof txClient) => Promise<unknown>) => fn(txClient));
    const sendWhatsApp = vi.fn().mockResolvedValue("wamid.xyz");

    const deps: FlowEngineDeps = { dbQuery, dbWithTransaction, sendWhatsApp };
    const result = await advanceFlow(deps, {
      bookingId: 42,
      toPhone: "+32495000000",
      lang: "nl",
      venues: VENUES,
    });

    expect(result.advanced).toBe(true);
    expect(result.sentNodeId).toBe("node-2");
    expect(sendWhatsApp).toHaveBeenCalledWith(
      "+32495000000",
      "Volgende stap!",
      undefined,
      undefined,
      "nl"
    );
  });

  it("advances to button-matched node (yes branch)", async () => {
    const yesNode = makeNode({ id: "node-yes", content_nl: "Geweldig!", content_en: "Great!" });
    const dbQuery = vi.fn()
      .mockResolvedValueOnce({ rows: [state] })
      .mockResolvedValueOnce({ rows: [currentNode] })
      .mockResolvedValueOnce({ rows: [yesNode] });
    const txClient = { query: vi.fn().mockResolvedValue({ rows: [] }) };
    const dbWithTransaction = vi.fn().mockImplementation(async (fn: (c: typeof txClient) => Promise<unknown>) => fn(txClient));
    const sendWhatsApp = vi.fn().mockResolvedValue("wamid.btn");

    const deps: FlowEngineDeps = { dbQuery, dbWithTransaction, sendWhatsApp };
    const result = await advanceFlow(deps, {
      bookingId: 42,
      toPhone: "+32495000000",
      lang: "nl",
      venues: VENUES,
      inboundButtonId: "yes",
    });

    expect(result.advanced).toBe(true);
    expect(result.sentNodeId).toBe("node-yes");
  });

  it("marks state completed when next_node_id is null (end-of-flow)", async () => {
    const endNode = makeNode({
      id: "node-end",
      next_rules: [{ condition: "default", match: null, next_node_id: null }],
    });
    const dbQuery = vi.fn()
      .mockResolvedValueOnce({ rows: [state] })
      .mockResolvedValueOnce({ rows: [endNode] });
    const txClient = { query: vi.fn().mockResolvedValue({ rows: [] }) };
    const dbWithTransaction = vi.fn().mockImplementation(async (fn: (c: typeof txClient) => Promise<unknown>) => fn(txClient));
    const sendWhatsApp = vi.fn();

    const deps: FlowEngineDeps = { dbQuery, dbWithTransaction, sendWhatsApp };
    const result = await advanceFlow(deps, {
      bookingId: 42,
      toPhone: "+32495000000",
      lang: "nl",
      venues: VENUES,
    });

    expect(result.advanced).toBe(true);
    expect(result.sentNodeId).toBeNull();
    expect(txClient.query).toHaveBeenCalledWith(
      expect.stringContaining("status = 'completed'"),
      expect.any(Array)
    );
    expect(sendWhatsApp).not.toHaveBeenCalled();
  });

  it("stays put when no rule matches (advanced:false)", async () => {
    const noMatchNode = makeNode({
      id: "node-strict",
      next_rules: [{ condition: "button_id", match: "yes", next_node_id: "node-yes" }],
    });
    const dbQuery = vi.fn()
      .mockResolvedValueOnce({ rows: [state] })
      .mockResolvedValueOnce({ rows: [noMatchNode] });
    const dbWithTransaction = vi.fn();
    const sendWhatsApp = vi.fn();

    const deps: FlowEngineDeps = { dbQuery, dbWithTransaction, sendWhatsApp };
    const result = await advanceFlow(deps, {
      bookingId: 42,
      toPhone: "+32495000000",
      lang: "nl",
      venues: VENUES,
      inboundButtonId: "nope",
    });

    expect(result.advanced).toBe(false);
    expect(sendWhatsApp).not.toHaveBeenCalled();
  });

  it("blocks advance when next node leaks venue (surprise-safety)", async () => {
    const badNext = makeNode({
      id: "node-bad",
      content_nl: "Eten bij Brasserie Appelmans!",
      content_en: "Dinner at Brasserie Appelmans!",
    });
    const dbQuery = vi.fn()
      .mockResolvedValueOnce({ rows: [state] })    // state (reveal_step=0)
      .mockResolvedValueOnce({ rows: [currentNode] })
      .mockResolvedValueOnce({ rows: [badNext] });
    const txClient = { query: vi.fn().mockResolvedValue({ rows: [] }) };
    const dbWithTransaction = vi.fn().mockImplementation(async (fn: (c: typeof txClient) => Promise<unknown>) => fn(txClient));

    const deps: FlowEngineDeps = {
      dbQuery,
      dbWithTransaction,
      sendWhatsApp: vi.fn(),
    };

    await expect(
      advanceFlow(deps, {
        bookingId: 42,
        toPhone: "+32495000000",
        lang: "nl",
        venues: VENUES,
      })
    ).rejects.toThrow(/Surprise-safety violation/);
  });
});

// ── bumpRevealStep ────────────────────────────────────────────────────────────

describe("bumpRevealStep", () => {
  it("calls UPDATE with the correct reveal_step", async () => {
    const txClient = { query: vi.fn().mockResolvedValue({ rows: [] }) };
    const dbWithTransaction = vi.fn().mockImplementation(async (fn: (c: typeof txClient) => Promise<unknown>) => fn(txClient));
    const deps = makeDeps();
    // Override dbWithTransaction
    (deps as unknown as { dbWithTransaction: typeof dbWithTransaction }).dbWithTransaction = dbWithTransaction;

    await bumpRevealStep(deps, { bookingId: 42, flowId: "flow-1", toStep: 1 });

    expect(txClient.query).toHaveBeenCalledWith(
      expect.stringContaining("reveal_step = $1"),
      [1, 42, "flow-1"]
    );
  });
});
