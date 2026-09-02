/**
 * Comm-flow Phase 4 timing: DST-aware Brussels offset (the fixed +02:00 was
 * wrong for winter bookings), travel-aware transit gaps (haversine + mode
 * speed, clamped 5-45 min, fixed-gap fallback), and negative offsets
 * resolving before their segment anchor.
 */
import { describe, it, expect } from "vitest";
import { brusselsUtcOffset, startInstant } from "../dayof/schedule.js";
import { computeAnchors, legTransitMs, type DayofLegInput } from "../dayof/sequence.js";
import { resolveFlowSequence, type DayofFlowNode } from "../dayof/flow-sequence.js";
import { loadDayofOffsets } from "../dayof/offsets.js";

const OFFSETS = loadDayofOffsets({});

function leg(over: Partial<DayofLegInput>): DayofLegInput {
  return {
    slotType: "activity",
    name: "A",
    address: "X 1, Antwerpen",
    funFact: null,
    confirmedTime: null,
    durationMin: 90,
    ...over,
  };
}

describe("brusselsUtcOffset", () => {
  it("is CEST in summer and CET in winter", () => {
    expect(brusselsUtcOffset("2026-07-10")).toBe("+02:00");
    expect(brusselsUtcOffset("2026-01-10")).toBe("+01:00");
  });

  it("makes winter start instants an hour later in UTC than the old fixed offset", () => {
    // 20:00 CET = 19:00Z (the fixed +02:00 wrongly produced 18:00Z).
    expect(startInstant("2026-01-10", "20:00").toISOString()).toBe("2026-01-10T19:00:00.000Z");
    expect(startInstant("2026-07-10", "20:00").toISOString()).toBe("2026-07-10T18:00:00.000Z");
  });
});

describe("legTransitMs", () => {
  const zuid = { lat: 51.211, lng: 4.395 };
  const centraal = { lat: 51.217, lng: 4.421 };

  it("falls back to the fixed gap without coordinates", () => {
    expect(legTransitMs(leg({}), leg({}), OFFSETS, "bike")).toBe(OFFSETS.transitGapMs);
    expect(legTransitMs(leg(zuid), leg({}), OFFSETS, "bike")).toBe(OFFSETS.transitGapMs);
    expect(legTransitMs(undefined, leg(zuid), OFFSETS, "bike")).toBe(OFFSETS.transitGapMs);
  });

  it("estimates from haversine + mode speed with a 5-45 min clamp", () => {
    const walkMs = legTransitMs(leg(zuid), leg(centraal), OFFSETS, "walk");
    const bikeMs = legTransitMs(leg(zuid), leg(centraal), OFFSETS, "bike");
    expect(bikeMs).toBeLessThan(walkMs);
    expect(bikeMs).toBeGreaterThanOrEqual(5 * 60_000);
    expect(walkMs).toBeLessThanOrEqual(45 * 60_000);
    // Same point → floor at 5 min, never 0.
    expect(legTransitMs(leg(zuid), leg(zuid), OFFSETS, "car")).toBe(5 * 60_000);
    // No mode falls back to bike, not car.
    expect(legTransitMs(leg(zuid), leg(centraal), OFFSETS, null)).toBe(bikeMs);
  });

  it("feeds computeAnchors: second leg starts after a travel-aware gap", () => {
    const legs = [leg(zuid), leg({ slotType: "restaurant", durationMin: null, ...centraal })];
    const withTravel = computeAnchors(legs, "2026-07-10", "19:00", OFFSETS, "walk");
    const fixed = computeAnchors(
      legs.map((l) => ({ ...l, lat: null, lng: null })),
      "2026-07-10",
      "19:00",
      OFFSETS,
    );
    const walkGap = withTravel.handoverAt[1]!.getTime() - withTravel.legEnd[0]!.getTime();
    const fixedGap = fixed.handoverAt[1]!.getTime() - fixed.legEnd[0]!.getTime();
    expect(fixedGap).toBe(OFFSETS.transitGapMs);
    expect(walkGap).not.toBe(fixedGap);
  });
});

describe("cta_url sends (Phase 5 directions)", () => {
  it("client sends an interactive cta_url payload; reply buttons win over cta", async () => {
    const { createWhatsAppClient } = await import("../whatsapp.js");
    const calls: Array<Record<string, unknown>> = [];
    const fetchImpl = (async (_url: string, init: { body: string }) => {
      calls.push(JSON.parse(init.body) as Record<string, unknown>);
      return { ok: true, json: async () => ({ messages: [{ id: "wamid.1" }] }) };
    }) as unknown as typeof fetch;
    const send = createWhatsAppClient({ apiToken: "t", phoneId: "p", fetchImpl });

    const cta = { displayText: "Open in Google Maps", url: "https://maps.google.com/x" };
    await send("32495000001", "Head out!", undefined, undefined, "nl", cta);
    expect(calls[0]!["type"]).toBe("interactive");
    expect((calls[0]!["interactive"] as { type: string }).type).toBe("cta_url");

    await send(
      "32495000001",
      "Pick one",
      [{ id: "a", title_nl: "Ja", title_en: "Yes" }],
      undefined,
      "nl",
      cta,
    );
    expect((calls[1]!["interactive"] as { type: string }).type).toBe("button");
  });
});

describe("customShapeForLegs", () => {
  it("maps ordered legs to the four booking shapes, null when empty", async () => {
    const { customShapeForLegs } = await import("../dayof/sequence.js");
    const act = leg({ slotType: "activity" });
    const rest = leg({ slotType: "restaurant" });
    expect(customShapeForLegs([])).toBeNull();
    expect(customShapeForLegs([act])).toBe("activity");
    expect(customShapeForLegs([rest])).toBe("restaurant");
    expect(customShapeForLegs([act, rest])).toBe("activity_restaurant");
    expect(customShapeForLegs([rest, act])).toBe("restaurant_activity");
  });
});

describe("editable start time (revealTime)", () => {
  it("overrides the default reveal hour when set, falls back when null", () => {
    const legs = [leg({})];
    const at0830 = computeAnchors(legs, "2026-07-10", "19:00", OFFSETS, null, "08:30");
    // 08:30 CEST = 06:30Z.
    expect(at0830.revealAt.toISOString()).toBe("2026-07-10T06:30:00.000Z");
    const dflt = computeAnchors(legs, "2026-07-10", "19:00", OFFSETS, null, null);
    expect(dflt.revealAt.getUTCHours()).toBe(OFFSETS.revealHour - 2); // 09:00 CEST = 07:00Z
  });

  it("flows through resolveFlowSequence to the reveal-segment node", () => {
    const node: DayofFlowNode = {
      id: "r1",
      step_order: 1,
      type: "message",
      segment: "reveal",
      offset_min: 0,
      content_nl: "Goeiemorgen!",
      content_en: "Morning!",
      buttons: null,
      next_rules: null,
      slot_mode: null,
      pinned_flow_family_id: null,
    };
    const steps = resolveFlowSequence({
      date: "2026-07-10",
      startTimePref: "19:00",
      legs: [leg({})],
      nodes: [node],
      offsets: OFFSETS,
      revealTime: "08:00",
    });
    expect(steps[0]!.scheduledFor.toISOString()).toBe("2026-07-10T06:00:00.000Z");
  });
});

describe("negative offsets", () => {
  it("schedules a node before its segment anchor", () => {
    const node: DayofFlowNode = {
      id: "n1",
      step_order: 1,
      type: "message",
      segment: "during_first_leg",
      offset_min: -10,
      content_nl: "Bijna daar!",
      content_en: "Almost there!",
      buttons: null,
      next_rules: null,
      slot_mode: null,
      pinned_flow_family_id: null,
    };
    const steps = resolveFlowSequence({
      date: "2026-07-10",
      startTimePref: "19:00",
      legs: [leg({})],
      nodes: [node],
      offsets: OFFSETS,
    });
    expect(steps).toHaveLength(1);
    // Leg 1 starts 19:00 CEST = 17:00Z; -10 min → 16:50Z.
    expect(steps[0]!.scheduledFor.toISOString()).toBe("2026-07-10T16:50:00.000Z");
  });
});
