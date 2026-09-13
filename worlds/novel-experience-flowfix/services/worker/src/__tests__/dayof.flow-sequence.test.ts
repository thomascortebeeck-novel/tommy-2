/**
 * Flows v2: day-of flow segment resolver — pure unit tests.
 * Mirrors dayof.sequence.test.ts fixtures so the two builders stay comparable.
 */
import { describe, it, expect } from "vitest";
import {
  resolveFlowSequence,
  type DayofFlowNode,
} from "../dayof/flow-sequence.js";
import { buildDayofSequence, type DayofLegInput } from "../dayof/sequence.js";
import { PROD_DAYOF_OFFSETS } from "../dayof/offsets.js";

const DATE = "2026-07-03";
const START = "20:00"; // 20:00+02 → 18:00Z

function activityLeg(over: Partial<DayofLegInput> = {}): DayofLegInput {
  return {
    slotType: "activity",
    name: "Keramiekstudio",
    address: "Nationalestraat 5, Antwerp",
    funFact: "Dit pand stamt uit 1897.",
    confirmedTime: null,
    durationMin: 90,
    ...over,
  };
}

function restaurantLeg(over: Partial<DayofFlowLeg> = {}): DayofLegInput {
  return {
    slotType: "restaurant",
    name: "Brasserie Antwerpen",
    address: "Groenplaats 1, Antwerp",
    funFact: null,
    confirmedTime: null,
    durationMin: null,
    ...over,
  };
}
type DayofFlowLeg = DayofLegInput;

let nextId = 0;
function node(over: Partial<DayofFlowNode>): DayofFlowNode {
  nextId += 1;
  return {
    id: `00000000-0000-4000-8000-${String(nextId).padStart(12, "0")}`,
    step_order: nextId,
    type: "message",
    segment: null,
    offset_min: 0,
    content_nl: "Hallo",
    content_en: "Hello",
    buttons: null,
    next_rules: null,
    slot_mode: null,
    pinned_flow_family_id: null,
    ...over,
  };
}

/** The seeded default template's shape (reveal / fact / handover / game offer). */
function defaultTemplateNodes(): DayofFlowNode[] {
  nextId = 0;
  return [
    node({ segment: "reveal", offset_min: 0, step_order: 1 }),
    node({ segment: "before_first", offset_min: 10, step_order: 2 }),
    node({ segment: "between", offset_min: 0, step_order: 3 }),
    node({
      segment: "during_restaurant",
      offset_min: PROD_DAYOF_OFFSETS.seatedBufferMs / 60_000,
      step_order: 4,
    }),
  ];
}

describe("resolveFlowSequence — segment anchoring", () => {
  it("2-leg activity-first: template instants match the legacy builder", () => {
    const legs = [activityLeg(), restaurantLeg()];
    const flow = resolveFlowSequence({
      date: DATE,
      startTimePref: START,
      legs,
      nodes: defaultTemplateNodes(),
      offsets: PROD_DAYOF_OFFSETS,
    });
    const legacy = buildDayofSequence({
      date: DATE,
      startTimePref: START,
      legs,
      plan: null, // default plan: 1 fact leg 1 + game offer after leg 1
      offsets: PROD_DAYOF_OFFSETS,
    });

    // Same shape: reveal, one interstitial fact, post-leg handover, game offer.
    expect(flow).toHaveLength(4);
    const legacyByKey = Object.fromEntries(
      legacy.map((s) => [s.stepKey, s.scheduledFor.getTime()]),
    );
    expect(flow[0]!.scheduledFor.getTime()).toBe(legacyByKey["day_of_reveal"]);
    expect(flow[2]!.scheduledFor.getTime()).toBe(legacyByKey["dayof_post_activity"]);
    expect(flow[3]!.scheduledFor.getTime()).toBe(legacyByKey["dayof_dinner_game_offer"]);
    // The fact block uses offset 10min vs legacy interstitialGap — both fire
    // after the reveal and before the handover.
    expect(flow[1]!.scheduledFor.getTime()).toBeGreaterThan(flow[0]!.scheduledFor.getTime());
    expect(flow[1]!.scheduledFor.getTime()).toBeLessThan(flow[2]!.scheduledFor.getTime());
  });

  it("restaurant-first: during_restaurant maps to leg 1, during_activity to leg 2", () => {
    const legs = [
      activityLeg({ confirmedTime: new Date("2026-07-03T18:30:00.000Z") }),
      restaurantLeg({ confirmedTime: new Date("2026-07-03T16:30:00.000Z") }),
    ];
    nextId = 0;
    const flow = resolveFlowSequence({
      date: DATE,
      startTimePref: START,
      legs,
      nodes: [
        node({ segment: "during_restaurant", step_order: 1 }),
        node({ segment: "during_activity", step_order: 2 }),
      ],
      offsets: PROD_DAYOF_OFFSETS,
    });
    expect(flow).toHaveLength(2);
    expect(flow[0]!.node.segment).toBe("during_restaurant");
    expect(flow[0]!.legIndex).toBe(0);
    expect(flow[0]!.scheduledFor.toISOString()).toBe("2026-07-03T16:30:00.000Z");
    expect(flow[1]!.node.segment).toBe("during_activity");
    expect(flow[1]!.legIndex).toBe(1);
    expect(flow[1]!.scheduledFor.toISOString()).toBe("2026-07-03T18:30:00.000Z");
  });

  it("1-leg activity-only: between/during_second/during_restaurant are skipped", () => {
    const flow = resolveFlowSequence({
      date: DATE,
      startTimePref: START,
      legs: [activityLeg()],
      nodes: defaultTemplateNodes(),
      offsets: PROD_DAYOF_OFFSETS,
    });
    // Only reveal + fact survive: no between (1 leg), no restaurant leg.
    expect(flow.map((s) => s.node.segment)).toEqual(["reveal", "before_first"]);
  });

  it("1-leg restaurant-only: the game offer fires DURING dinner (typed segment)", () => {
    const flow = resolveFlowSequence({
      date: DATE,
      startTimePref: START,
      legs: [restaurantLeg()],
      nodes: defaultTemplateNodes(),
      offsets: PROD_DAYOF_OFFSETS,
    });
    const segs = flow.map((s) => s.node.segment);
    expect(segs).toContain("during_restaurant");
    expect(segs).not.toContain("between");
  });

  it("caps blocks per segment at 5, keeping the lowest offsets", () => {
    nextId = 0;
    const nodes = [0, 5, 10, 15, 20, 25, 30].map((off, i) =>
      node({ segment: "before_first", offset_min: off, step_order: i + 1 }),
    );
    const flow = resolveFlowSequence({
      date: DATE,
      startTimePref: START,
      legs: [activityLeg()],
      nodes,
      offsets: PROD_DAYOF_OFFSETS,
    });
    expect(flow).toHaveLength(5);
    expect(flow.map((s) => s.node.offset_min)).toEqual([0, 5, 10, 15, 20]);
  });

  it("revealStepAt: 0 before the reveal is impossible from segments; 1 after reveal; 2 after between", () => {
    const legs = [activityLeg(), restaurantLeg()];
    nextId = 0;
    const flow = resolveFlowSequence({
      date: DATE,
      startTimePref: START,
      legs,
      nodes: [
        node({ segment: "reveal", step_order: 1 }),
        node({ segment: "between", step_order: 2 }),
        node({ segment: "wrap_up", step_order: 3 }),
      ],
      offsets: PROD_DAYOF_OFFSETS,
    });
    expect(flow[0]!.revealStepAt).toBe(1); // reveal instant names venue 1
    expect(flow[1]!.revealStepAt).toBe(2); // between handover names venue 2
    expect(flow[2]!.revealStepAt).toBe(2);
  });

  it("returns [] with no legs and skips nodes without a segment", () => {
    expect(
      resolveFlowSequence({
        date: DATE,
        startTimePref: START,
        legs: [],
        nodes: defaultTemplateNodes(),
        offsets: PROD_DAYOF_OFFSETS,
      }),
    ).toEqual([]);
    nextId = 0;
    const flow = resolveFlowSequence({
      date: DATE,
      startTimePref: START,
      legs: [activityLeg()],
      nodes: [node({ segment: null })],
      offsets: PROD_DAYOF_OFFSETS,
    });
    expect(flow).toEqual([]);
  });
});
