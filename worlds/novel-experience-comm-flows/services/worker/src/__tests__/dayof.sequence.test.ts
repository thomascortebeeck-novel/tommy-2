/**
 * J6 (spec D7): variable day-of sequence builder — pure unit tests.
 * No Postgres, no network, no clock: everything is deterministic input → output.
 */
import { describe, it, expect } from "vitest";
import { DayofPlan, DEFAULT_DAYOF_PLAN } from "@novel/shared";
import {
  buildDayofSequence,
  orderLegsByConfirmedTime,
  splitFunFacts,
  type DayofLegInput,
} from "../dayof/sequence.js";
import {
  PROD_DAYOF_OFFSETS,
  COMPRESSED_DAYOF_OFFSETS,
  loadDayofOffsets,
} from "../dayof/offsets.js";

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

function restaurantLeg(over: Partial<DayofLegInput> = {}): DayofLegInput {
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

function iso(s: string): Date {
  return new Date(s);
}

describe("orderLegsByConfirmedTime", () => {
  const expStart = iso("2026-07-03T18:00:00.000Z");

  it("keeps activity-first when nothing is confirmed (legacy tiebreak)", () => {
    const ordered = orderLegsByConfirmedTime([restaurantLeg(), activityLeg()], expStart);
    expect(ordered.map((l) => l.slotType)).toEqual(["activity", "restaurant"]);
  });

  it("orders by confirmed_time — restaurant-first works naturally", () => {
    const ordered = orderLegsByConfirmedTime(
      [
        activityLeg({ confirmedTime: iso("2026-07-03T18:30:00.000Z") }),
        restaurantLeg({ confirmedTime: iso("2026-07-03T16:30:00.000Z") }),
      ],
      expStart,
    );
    expect(ordered.map((l) => l.slotType)).toEqual(["restaurant", "activity"]);
  });
});

describe("splitFunFacts — governance cap (3 per position)", () => {
  it("splits newline-separated facts and honors the requested count", () => {
    expect(splitFunFacts("a\nb\nc", 2)).toEqual(["a", "b"]);
  });

  it("caps at 3 even when more are requested and available", () => {
    expect(splitFunFacts("a\nb\nc\nd\ne", 99)).toEqual(["a", "b", "c"]);
  });

  it("returns nothing without a fun_fact or with 0 requested", () => {
    expect(splitFunFacts(null, 2)).toEqual([]);
    expect(splitFunFacts("a\nb", 0)).toEqual([]);
  });
});

describe("buildDayofSequence — default plan (null) keeps legacy timings", () => {
  const steps = buildDayofSequence({
    date: DATE,
    startTimePref: START,
    legs: [activityLeg(), restaurantLeg()],
    plan: null,
    offsets: PROD_DAYOF_OFFSETS,
  });

  it("emits reveal + 1 default fact + post-activity handover + game offer, in order", () => {
    expect(steps.map((s) => s.stepKey)).toEqual([
      "day_of_reveal",
      "dayof_fact_leg1_1",
      "dayof_post_activity",
      "dayof_dinner_game_offer",
    ]);
  });

  it("keeps the legacy reveal/handover/game-offer instants exactly", () => {
    const byKey = Object.fromEntries(steps.map((s) => [s.stepKey, s.scheduledFor.toISOString()]));
    // reveal 09:00+02 = 07:00Z
    expect(byKey["day_of_reveal"]).toBe("2026-07-03T07:00:00.000Z");
    // post-activity = 20:00+02 + 90min + 15min transit = 21:45+02 = 19:45Z
    expect(byKey["dayof_post_activity"]).toBe("2026-07-03T19:45:00.000Z");
    // game offer = seated at leg 2 (fallback = handover) + 20min = 20:05Z
    expect(byKey["dayof_dinner_game_offer"]).toBe("2026-07-03T20:05:00.000Z");
    // default fact rides 10min after the reveal
    expect(byKey["dayof_fact_leg1_1"]).toBe("2026-07-03T07:10:00.000Z");
  });

  it("puts THAT leg's venue on each handover (activity first, then restaurant)", () => {
    const reveal = steps.find((s) => s.stepKey === "day_of_reveal")!;
    expect(reveal.params.firstVenueName).toBe("Keramiekstudio");
    expect(reveal.params.firstVenueAddress).toBe("Nationalestraat 5, Antwerp");
    expect(reveal.params.secondVenueName).toBe("Brasserie Antwerpen");
    const handover = steps.find((s) => s.stepKey === "dayof_post_activity")!;
    expect(handover.params.nextVenueName).toBe("Brasserie Antwerpen");
    expect(handover.params.prevSlotType).toBe("activity");
  });

  it("null plan equals DEFAULT_DAYOF_PLAN output", () => {
    const explicit = buildDayofSequence({
      date: DATE,
      startTimePref: START,
      legs: [activityLeg(), restaurantLeg()],
      plan: DEFAULT_DAYOF_PLAN,
      offsets: PROD_DAYOF_OFFSETS,
    });
    expect(explicit).toEqual(steps);
  });
});

describe("buildDayofSequence — restaurant-first ordering", () => {
  const steps = buildDayofSequence({
    date: DATE,
    startTimePref: START,
    legs: [
      activityLeg({ confirmedTime: iso("2026-07-03T18:30:00.000Z") }), // 20:30+02
      restaurantLeg({
        confirmedTime: iso("2026-07-03T16:30:00.000Z"), // 18:30+02
        funFact: "De Groenplaats was ooit een kerkhof.",
      }),
    ],
    plan: null,
    offsets: PROD_DAYOF_OFFSETS,
  });

  it("produces restaurant directions first, activity handover second", () => {
    const reveal = steps.find((s) => s.stepKey === "day_of_reveal")!;
    expect(reveal.params.firstVenueName).toBe("Brasserie Antwerpen");
    expect(reveal.params.firstVenueAddress).toBe("Groenplaats 1, Antwerp");
    expect(reveal.params.secondVenueName).toBe("Keramiekstudio");

    const handover = steps.find((s) => s.stepKey === "dayof_post_activity")!;
    expect(handover.params.nextVenueName).toBe("Keramiekstudio");
    expect(handover.params.prevSlotType).toBe("restaurant");
  });

  it("derives leg timings from confirmed_time (restaurant leg first)", () => {
    const byKey = Object.fromEntries(steps.map((s) => [s.stepKey, s.scheduledFor.toISOString()]));
    // restaurant 16:30Z + default 90min duration + 15min transit = 18:15Z
    expect(byKey["dayof_post_activity"]).toBe("2026-07-03T18:15:00.000Z");
    // game offer after leg 1 = seated at leg 2 (confirmed 18:30Z) + 20min
    expect(byKey["dayof_dinner_game_offer"]).toBe("2026-07-03T18:50:00.000Z");
    // default fact = restaurant fun_fact, 10min after the reveal
    expect(byKey["dayof_fact_leg1_1"]).toBe("2026-07-03T07:10:00.000Z");
  });
});

describe("buildDayofSequence — custom plan (2 facts before leg 1, game offer after leg 2)", () => {
  const plan = DayofPlan.parse({
    legs: [
      { beforeFacts: 2, afterGameOffer: false },
      { beforeFacts: 0, afterGameOffer: true },
    ],
  });
  const steps = buildDayofSequence({
    date: DATE,
    startTimePref: START,
    legs: [
      activityLeg({ funFact: "Fact one.\nFact two.\nFact three." }),
      restaurantLeg(),
    ],
    plan,
    offsets: PROD_DAYOF_OFFSETS,
  });

  it("emits the expected step_keys in chronological order", () => {
    expect(steps.map((s) => s.stepKey)).toEqual([
      "day_of_reveal",
      "dayof_fact_leg1_1",
      "dayof_fact_leg1_2",
      "dayof_post_activity",
      "dayof_dinner_game_offer_leg2",
    ]);
  });

  it("spaces the facts by interstitialGap and lands the game offer after leg 2", () => {
    const at = (k: string) =>
      steps.find((s) => s.stepKey === k)!.scheduledFor.getTime();
    expect(at("dayof_fact_leg1_1") - at("day_of_reveal")).toBe(
      PROD_DAYOF_OFFSETS.interstitialGapMs,
    );
    expect(at("dayof_fact_leg1_2") - at("dayof_fact_leg1_1")).toBe(
      PROD_DAYOF_OFFSETS.interstitialGapMs,
    );
    // leg 2 start (fallback = handover 19:45Z) + default 90min + 20min buffer
    expect(new Date(at("dayof_dinner_game_offer_leg2")).toISOString()).toBe(
      "2026-07-03T21:35:00.000Z",
    );
  });

  it("carries the fact content into template params (template-only rendering)", () => {
    expect(steps.find((s) => s.stepKey === "dayof_fact_leg1_1")!.params.funFact).toBe("Fact one.");
    expect(steps.find((s) => s.stepKey === "dayof_fact_leg1_2")!.params.funFact).toBe("Fact two.");
  });
});

describe("buildDayofSequence — interstitial cap (3 per position)", () => {
  it("never schedules more than 3 facts for a position, whatever the plan says", () => {
    const steps = buildDayofSequence({
      date: DATE,
      startTimePref: START,
      legs: [
        activityLeg({ funFact: "a\nb\nc\nd\ne" }),
        restaurantLeg(),
      ],
      // Bypass Zod deliberately (defense in depth): the builder itself caps.
      plan: { legs: [{ beforeFacts: 99, afterGameOffer: false }] } as never,
      offsets: PROD_DAYOF_OFFSETS,
    });
    const facts = steps.filter((s) => s.stepKey.startsWith("dayof_fact_leg1_"));
    expect(facts).toHaveLength(3);
  });

  it("Zod schema rejects beforeFacts above the cap", () => {
    const bad = DayofPlan.safeParse({ legs: [{ beforeFacts: 4, afterGameOffer: false }] });
    expect(bad.success).toBe(false);
  });
});

describe("day-of offsets config (single object, env-overridable)", () => {
  it("defaults to production timings", () => {
    expect(loadDayofOffsets({})).toBe(PROD_DAYOF_OFFSETS);
    expect(PROD_DAYOF_OFFSETS.transitGapMs).toBe(15 * 60_000);
    expect(PROD_DAYOF_OFFSETS.seatedBufferMs).toBe(20 * 60_000);
    expect(PROD_DAYOF_OFFSETS.defaultLegDurationMs).toBe(90 * 60_000);
    expect(PROD_DAYOF_OFFSETS.revealHour).toBe(9);
  });

  it("DAYOF_OFFSETS_COMPRESSED=1 switches to seconds-scale offsets", () => {
    expect(loadDayofOffsets({ DAYOF_OFFSETS_COMPRESSED: "1" })).toBe(COMPRESSED_DAYOF_OFFSETS);
    expect(COMPRESSED_DAYOF_OFFSETS.transitGapMs).toBeLessThan(60_000);
    expect(COMPRESSED_DAYOF_OFFSETS.interstitialGapMs).toBeLessThan(60_000);
  });

  it("compressed offsets compress the whole timeline (seconds between steps)", () => {
    const steps = buildDayofSequence({
      date: DATE,
      startTimePref: START,
      legs: [activityLeg({ durationMin: null }), restaurantLeg()],
      plan: null,
      offsets: COMPRESSED_DAYOF_OFFSETS,
    });
    const at = (k: string) => steps.find((s) => s.stepKey === k)!.scheduledFor.getTime();
    // fact 2s after reveal
    expect(at("dayof_fact_leg1_1") - at("day_of_reveal")).toBe(2_000);
    // leg 1 (starts 18:00Z) runs 30s, transit 10s → handover 40s after start
    expect(at("dayof_post_activity")).toBe(iso("2026-07-03T18:00:40.000Z").getTime());
    // game offer 5s after seated at leg 2 (fallback = handover)
    expect(at("dayof_dinner_game_offer") - at("dayof_post_activity")).toBe(5_000);
  });
});

describe("buildDayofSequence — single-leg booking", () => {
  it("emits one handover; game offer lands after the leg ends", () => {
    const steps = buildDayofSequence({
      date: DATE,
      startTimePref: START,
      legs: [activityLeg()],
      plan: null,
      offsets: PROD_DAYOF_OFFSETS,
    });
    expect(steps.map((s) => s.stepKey)).toEqual([
      "day_of_reveal",
      "dayof_fact_leg1_1",
      "dayof_dinner_game_offer",
    ]);
    // 18:00Z + 90min + 20min buffer = 19:50Z
    expect(steps.at(-1)!.scheduledFor.toISOString()).toBe("2026-07-03T19:50:00.000Z");
  });
});
