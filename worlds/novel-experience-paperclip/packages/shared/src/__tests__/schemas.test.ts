import { describe, expect, it } from "vitest";
import {
  AdminBookingReject,
  AdminDayofPlanUpdate,
  BookingCreate,
  BrowseQuery,
  DayofPlan,
  DAYOF_MAX_INTERSTITIALS_PER_POSITION,
  DEFAULT_DAYOF_PLAN,
  ExperienceReviewSubmission,
  QuizSubmission,
  WaitlistSignup
} from "../schemas";
import {
  EXPERIENCE_THEMES,
  GROUP_SIZE,
  OCCASIONS,
  OCCASION_THEME_AFFINITY,
  SCORE_WEIGHTS
} from "../constants";

const validBooking = {
  type: "single" as const,
  groupSize: 2,
  budgetTier: 3,
  date: "2026-07-10",
  startTimePref: "20:00" as const,
  maxDistanceKm: 20,
  travelMode: "public" as const,
  slots: [{ slotType: "activity" as const }]
};

describe("locked business constants (PRD §6.2)", () => {
  it("SCORE_WEIGHTS match the §6.2 Gate G2 invariant exactly (amended 2026-07-08)", () => {
    // Operator amendment 2026-07-08: distance is a hard gate (filter), not a
    // score component; its released 0.15 moved to feedback (RATING_MATCH_BONUS).
    expect(SCORE_WEIGHTS).toEqual({
      tasteCosine: 0.4,
      axisAlignment: 0.3,
      distanceFactor: 0,
      categoryStrength: 0.15,
      freshnessBonus: 0.05
    });
  });

  it("GROUP_SIZE bounds are [2,6]", () => {
    expect(GROUP_SIZE).toEqual({ min: 2, max: 6 });
  });

  it("OCCASION_THEME_AFFINITY keys are valid occasions and values valid themes", () => {
    for (const [occasion, themes] of Object.entries(OCCASION_THEME_AFFINITY)) {
      expect(OCCASIONS).toContain(occasion);
      for (const theme of themes) {
        expect(EXPERIENCE_THEMES).toContain(theme);
      }
    }
  });
});

describe("BookingCreate schema invariants", () => {
  it("accepts a well-formed single booking and applies defaults", () => {
    const parsed = BookingCreate.parse(validBooking);
    expect(parsed.language).toBe("nl");
    expect(parsed.accessibilityNeeds).toEqual([]);
    expect(parsed.whatsappOptIn).toBe(false);
  });

  it("slot chosenCategory is optional (absent = surprise me) and length-capped", () => {
    expect(
      BookingCreate.parse({
        ...validBooking,
        slots: [{ slotType: "activity", chosenCategory: "adventure" }]
      }).slots[0]?.chosenCategory
    ).toBe("adventure");
    expect(() =>
      BookingCreate.parse({
        ...validBooking,
        slots: [{ slotType: "activity", chosenCategory: "x".repeat(101) }]
      })
    ).toThrow();
  });

  it("rejects the removed mysteryMode/themeTags fields via strict slot shape", () => {
    // Extra keys are stripped (zod default) — but the schema must not expose them.
    const parsed = BookingCreate.parse({
      ...validBooking,
      themeTags: ["foodie"],
      slots: [{ slotType: "activity", mysteryMode: "full" }]
    }) as Record<string, unknown>;
    expect(parsed["themeTags"]).toBeUndefined();
    expect((parsed["slots"] as Array<Record<string, unknown>>)[0]?.["mysteryMode"]).toBeUndefined();
  });

  it("whatsappOptIn defaults to false when absent", () => {
    expect(BookingCreate.parse(validBooking).whatsappOptIn).toBe(false);
  });

  it("whatsappOptIn accepts explicit true/false (NOVA-301)", () => {
    expect(BookingCreate.parse({ ...validBooking, whatsappOptIn: true }).whatsappOptIn).toBe(true);
    expect(BookingCreate.parse({ ...validBooking, whatsappOptIn: false }).whatsappOptIn).toBe(false);
  });

  it("enforces groupSize bounds [2,6]", () => {
    expect(() => BookingCreate.parse({ ...validBooking, groupSize: 1 })).toThrow();
    expect(() => BookingCreate.parse({ ...validBooking, groupSize: 7 })).toThrow();
  });

  it("enforces the ISO YYYY-MM-DD date shape", () => {
    expect(() => BookingCreate.parse({ ...validBooking, date: "10/07/2026" })).toThrow();
  });

  it("superRefine: single needs exactly 1 slot", () => {
    expect(() =>
      BookingCreate.parse({
        ...validBooking,
        slots: [validBooking.slots[0], validBooking.slots[0]]
      })
    ).toThrow(/single booking needs exactly 1 slot/);
  });

  it("superRefine: multi needs exactly 2 slots", () => {
    expect(() => BookingCreate.parse({ ...validBooking, type: "multi" })).toThrow(
      /multi booking needs exactly 2 slots/
    );
  });

  it("superRefine: multi needs one activity AND one restaurant", () => {
    expect(() =>
      BookingCreate.parse({
        ...validBooking,
        type: "multi",
        slots: [{ slotType: "activity" }, { slotType: "activity" }]
      })
    ).toThrow(/one activity and one restaurant/);
    expect(() =>
      BookingCreate.parse({
        ...validBooking,
        type: "multi",
        slots: [{ slotType: "activity" }, { slotType: "restaurant" }]
      })
    ).not.toThrow();
  });

  it("superRefine: themed needs a themeId and derives slots server-side (none sent)", () => {
    expect(() => BookingCreate.parse({ ...validBooking, type: "themed", slots: [] })).toThrow(
      /themed booking needs a themeId/
    );
    expect(() =>
      BookingCreate.parse({ ...validBooking, type: "themed", themeId: 4 })
    ).toThrow(/derives its slots from the preset/);
    expect(() =>
      BookingCreate.parse({ ...validBooking, type: "themed", themeId: 4, slots: [] })
    ).not.toThrow();
  });

  // ── J2 (spec D2): optional preferredEntity — detail-page pick pinning ──────
  it("preferredEntity is optional and absent by default", () => {
    expect(BookingCreate.parse(validBooking).preferredEntity).toBeUndefined();
  });

  it("accepts a preferredEntity matching a slot type", () => {
    const parsed = BookingCreate.parse({
      ...validBooking,
      preferredEntity: { slotType: "activity", entityId: 7 }
    });
    expect(parsed.preferredEntity).toEqual({ slotType: "activity", entityId: 7 });
  });

  it("rejects a preferredEntity with a non-positive or non-integer entityId", () => {
    expect(() =>
      BookingCreate.parse({ ...validBooking, preferredEntity: { slotType: "activity", entityId: 0 } })
    ).toThrow();
    expect(() =>
      BookingCreate.parse({ ...validBooking, preferredEntity: { slotType: "activity", entityId: 1.5 } })
    ).toThrow();
  });

  it("superRefine: preferredEntity.slotType must match one of the slots", () => {
    expect(() =>
      BookingCreate.parse({
        ...validBooking,
        preferredEntity: { slotType: "restaurant", entityId: 3 }
      })
    ).toThrow(/preferredEntity.slotType must match one of the slots/);
    // A multi booking carries both slot types, so restaurant picks are fine there.
    expect(() =>
      BookingCreate.parse({
        ...validBooking,
        type: "multi",
        slots: [
          { slotType: "activity" },
          { slotType: "restaurant" }
        ],
        preferredEntity: { slotType: "restaurant", entityId: 3 }
      })
    ).not.toThrow();
  });
});

describe("supporting schemas", () => {
  it("QuizSubmission clamps axes to [-1,1] and weights to [0,1]", () => {
    const base = {
      axes: { active_calm: 0, handson_spectator: 0, novelty_comfort: 0, heady_sensory: 0, lively_intimate: 0 },
      categoryVector: { food: 0.5 }
    };
    expect(() => QuizSubmission.parse(base)).not.toThrow();
    expect(() => QuizSubmission.parse({ ...base, axes: { ...base.axes, active_calm: 2 } })).toThrow();
    expect(() => QuizSubmission.parse({ ...base, categoryVector: { food: 1.5 } })).toThrow();
  });

  it("BrowseQuery coerces query strings and enforces ranges", () => {
    expect(BrowseQuery.parse({ budgetTier: "3" }).budgetTier).toBe(3);
    expect(() => BrowseQuery.parse({ maxDistanceKm: "9999" })).toThrow();
  });

  it("ExperienceReviewSubmission enforces a 1..5 integer rating", () => {
    expect(ExperienceReviewSubmission.parse({ rating: 5 }).language).toBe("nl");
    expect(() => ExperienceReviewSubmission.parse({ rating: 0 })).toThrow();
    expect(() => ExperienceReviewSubmission.parse({ rating: 3.5 })).toThrow();
  });

  it("AdminBookingReject defaults action to 'cancel' and rejects unknown actions", () => {
    expect(AdminBookingReject.parse({}).action).toBe("cancel");
    expect(() => AdminBookingReject.parse({ action: "delete" })).toThrow();
  });

  it("WaitlistSignup trims + lower-cases email and validates city", () => {
    const parsed = WaitlistSignup.parse({ email: "  Foo@Bar.COM ", city: "Gent" });
    expect(parsed.email).toBe("foo@bar.com");
    expect(parsed.locale).toBe("nl");
    expect(() => WaitlistSignup.parse({ email: "not-an-email", city: "Gent" })).toThrow();
    expect(() => WaitlistSignup.parse({ email: "a@b.com", city: "" })).toThrow();
  });
});

describe("DayofPlan (J6, spec D7)", () => {
  it("accepts a valid positional plan (1-2 legs)", () => {
    const plan = DayofPlan.parse({
      legs: [
        { beforeFacts: 2, afterGameOffer: false },
        { beforeFacts: 0, afterGameOffer: true },
      ],
    });
    expect(plan.legs).toHaveLength(2);
  });

  it("caps beforeFacts at 3 per position (governance)", () => {
    expect(DAYOF_MAX_INTERSTITIALS_PER_POSITION).toBe(3);
    expect(
      DayofPlan.safeParse({ legs: [{ beforeFacts: 4, afterGameOffer: false }] }).success,
    ).toBe(false);
    expect(
      DayofPlan.safeParse({ legs: [{ beforeFacts: 3, afterGameOffer: true }] }).success,
    ).toBe(true);
  });

  it("rejects empty or >2-leg plans and negative counts", () => {
    expect(DayofPlan.safeParse({ legs: [] }).success).toBe(false);
    expect(
      DayofPlan.safeParse({
        legs: [
          { beforeFacts: 0, afterGameOffer: false },
          { beforeFacts: 0, afterGameOffer: false },
          { beforeFacts: 0, afterGameOffer: false },
        ],
      }).success,
    ).toBe(false);
    expect(
      DayofPlan.safeParse({ legs: [{ beforeFacts: -1, afterGameOffer: false }] }).success,
    ).toBe(false);
  });

  it("DEFAULT_DAYOF_PLAN is itself valid: 1 fact before leg 1, game offer after leg 1", () => {
    expect(DayofPlan.parse(DEFAULT_DAYOF_PLAN)).toEqual(DEFAULT_DAYOF_PLAN);
    expect(DEFAULT_DAYOF_PLAN.legs[0]).toEqual({ beforeFacts: 1, afterGameOffer: true });
  });

  it("AdminDayofPlanUpdate accepts a plan or null (clear), rejects garbage", () => {
    expect(AdminDayofPlanUpdate.parse({ dayofPlan: null }).dayofPlan).toBeNull();
    expect(
      AdminDayofPlanUpdate.safeParse({ dayofPlan: { legs: "nope" } }).success,
    ).toBe(false);
  });
});

describe("flows v2 — segments, game profiles, matching constants (2026-07-09)", () => {
  const msgNode = (stepOrder: number, segment?: string) => ({
    stepOrder,
    type: "message" as const,
    contentNl: "Hallo",
    contentEn: "Hello",
    nextRules: [{ condition: "default" as const, match: null, nextStepOrder: null }],
    ...(segment ? { segment } : {}),
  });

  it("GAME_SCORE_WEIGHTS sum to 1 with the approved blend", async () => {
    const { GAME_SCORE_WEIGHTS } = await import("../constants");
    expect(GAME_SCORE_WEIGHTS).toEqual({ axisAlignment: 0.5, priority: 0.25, feedback: 0.25 });
    const sum = Object.values(GAME_SCORE_WEIGHTS).reduce((a, b) => a + b, 0);
    expect(sum).toBeCloseTo(1, 10);
  });

  it("accepts a valid dayof_custom flow with segment-anchored nodes", async () => {
    const { FlowCreate } = await import("../schemas");
    const parsed = FlowCreate.parse({
      name: "Custom evening",
      trigger: "adhoc",
      kind: "dayof_custom", customShape: "activity_restaurant",
      nodes: [msgNode(1, "reveal"), msgNode(2, "during_restaurant")],
    });
    expect(parsed.nodes[1]?.offsetMin).toBe(0); // default
  });

  it("rejects day-of nodes without a segment", async () => {
    const { FlowCreate } = await import("../schemas");
    expect(() =>
      FlowCreate.parse({
        name: "x",
        trigger: "adhoc",
        kind: "dayof_custom", customShape: "activity_restaurant",
        nodes: [msgNode(1)],
      }),
    ).toThrow(/require a segment/);
  });

  it("rejects segments and game_slot nodes on game-kind flows", async () => {
    const { FlowCreate } = await import("../schemas");
    expect(() =>
      FlowCreate.parse({
        name: "x",
        trigger: "adhoc",
        kind: "game",
        nodes: [msgNode(1, "reveal")],
      }),
    ).toThrow(/only valid on day-of flows/);
  });

  it("game_slot requires slotMode; pinned requires a family id", async () => {
    const { FlowCreate } = await import("../schemas");
    const slot = { stepOrder: 2, type: "game_slot" as const, segment: "during_restaurant", nextRules: [] };
    expect(() =>
      FlowCreate.parse({
        name: "x", trigger: "adhoc", kind: "dayof_custom", customShape: "activity_restaurant",
        nodes: [msgNode(1, "reveal"), slot],
      }),
    ).toThrow(/requires slotMode/);
    expect(() =>
      FlowCreate.parse({
        name: "x", trigger: "adhoc", kind: "dayof_custom", customShape: "activity_restaurant",
        nodes: [msgNode(1, "reveal"), { ...slot, slotMode: "pinned" }],
      }),
    ).toThrow(/requires pinnedFlowFamilyId/);
    expect(() =>
      FlowCreate.parse({
        name: "x", trigger: "adhoc", kind: "dayof_custom", customShape: "activity_restaurant",
        nodes: [msgNode(1, "reveal"), { ...slot, slotMode: "matched" }],
      }),
    ).not.toThrow();
  });

  it("caps blocks per segment at 5", async () => {
    const { FlowCreate } = await import("../schemas");
    const nodes = [1, 2, 3, 4, 5, 6].map((i) => msgNode(i, "before_first"));
    expect(() =>
      FlowCreate.parse({ name: "x", trigger: "adhoc", kind: "dayof_custom", customShape: "activity_restaurant", nodes }),
    ).toThrow(/exceeds the cap of 5/);
  });

  it("dayof_theme flows require a themeId", async () => {
    const { FlowCreate } = await import("../schemas");
    expect(() =>
      FlowCreate.parse({
        name: "x", trigger: "adhoc", kind: "dayof_theme",
        nodes: [msgNode(1, "reveal")],
      }),
    ).toThrow(/require a themeId/);
  });

  it("GameProfileInput defaults + attachment coercion", async () => {
    const { GameProfileInput } = await import("../schemas");
    const p = GameProfileInput.parse({ attachedRestaurantId: "12" });
    expect(p.priority).toBe(5);
    expect(p.gameType).toBe("quiz");
    expect(p.attachedRestaurantId).toBe(12);
    expect(p.timingTags).toEqual([]);
    expect(() => GameProfileInput.parse({ axisActiveCalm: 2 })).toThrow();
  });
});
