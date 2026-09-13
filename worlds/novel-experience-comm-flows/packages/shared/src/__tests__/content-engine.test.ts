import { describe, expect, it } from "vitest";
import {
  CONTENT_STEP_BUDGET,
  MAX_CONTENT_PER_WINDOW,
  assertContentSendable,
  attributeExperienceScoreToContent,
  contentBudgetForStep,
  contentFeedbackScore,
  dayOfContentBudget,
  evaluatePredicate,
  haversineKm,
  pickContentForStep,
  planWindowContent,
  renderContentBody,
  scoreContentItem,
  scoreRuleSet,
  selectContentForStep,
  type ContentItem,
  type ContentPredicate,
  type ContentRuleSet,
  type ContentSelectionContext,
} from "../content-engine";

/* ------------------------------ factories -------------------------------- */

function ctx(over: Partial<ContentSelectionContext> = {}): ContentSelectionContext {
  return {
    trigger: "dayof_post_activity",
    language: "en",
    slotType: "activity",
    activityId: 42,
    restaurantId: 7,
    categories: ["escape_room"],
    themeTags: ["cozy"],
    occasion: "anniversary",
    groupSize: 2,
    city: "Antwerp",
    indoorOutdoor: "indoor",
    weather: "clear",
    tempC: 18,
    timeOfDayMin: 20 * 60,
    entityLat: 51.221,
    entityLng: 4.4,
    userAxes: { active_calm: 0.8, heady_sensory: -0.5 },
    userCategoryVector: { escape_room: 0.9, food: 0.2 },
    seenContentIds: new Set<number>(),
    ...over,
  };
}

let nextId = 1;
function pred(p: Partial<ContentPredicate> & Pick<ContentPredicate, "param" | "operator" | "value">): ContentPredicate {
  return { isGate: false, ...p };
}
function set(weight: number, predicates: ContentPredicate[], label?: string): ContentRuleSet {
  return { weight, predicates, label };
}
function item(over: Partial<ContentItem> = {}): ContentItem {
  return {
    contentId: nextId++,
    kind: "fact",
    sequenceTrigger: "dayof_post_activity",
    waComponent: "text",
    bodyNl: "NL",
    bodyEn: "EN",
    payload: {},
    priority: 0,
    isDefault: false,
    status: "approved",
    ruleSets: [set(10, [])],
    feedback: null,
    ...over,
  };
}

/* ---------------------------- predicate eval ----------------------------- */

describe("evaluatePredicate", () => {
  it("matches entity id gates and rejects the wrong venue", () => {
    expect(evaluatePredicate(pred({ param: "activity_id", operator: "eq", value: 42 }), ctx())).toBe(true);
    expect(evaluatePredicate(pred({ param: "activity_id", operator: "eq", value: 99 }), ctx())).toBe(false);
  });

  it("matches category / theme by intersection", () => {
    expect(evaluatePredicate(pred({ param: "category", operator: "in", value: ["escape_room", "art"] }), ctx())).toBe(true);
    expect(evaluatePredicate(pred({ param: "theme_tag", operator: "contains", value: ["nightlife"] }), ctx())).toBe(false);
  });

  it("matches occasion / slot_type / language / city", () => {
    expect(evaluatePredicate(pred({ param: "occasion", operator: "eq", value: "anniversary" }), ctx())).toBe(true);
    expect(evaluatePredicate(pred({ param: "slot_type", operator: "eq", value: "restaurant" }), ctx())).toBe(false);
    expect(evaluatePredicate(pred({ param: "language", operator: "eq", value: "en" }), ctx())).toBe(true);
    expect(evaluatePredicate(pred({ param: "city", operator: "eq", value: "Antwerp" }), ctx())).toBe(true);
  });

  it("compares group_size with gte/lte/between", () => {
    expect(evaluatePredicate(pred({ param: "group_size", operator: "gte", value: 2 }), ctx({ groupSize: 4 }))).toBe(true);
    expect(evaluatePredicate(pred({ param: "group_size", operator: "lte", value: 3 }), ctx({ groupSize: 4 }))).toBe(false);
    expect(evaluatePredicate(pred({ param: "group_size", operator: "between", value: [2, 4] }), ctx({ groupSize: 3 }))).toBe(true);
  });

  it("weather fails CLOSED when the forecast is unknown", () => {
    expect(evaluatePredicate(pred({ param: "weather", operator: "eq", value: "rain" }), ctx({ weather: "rain" }))).toBe(true);
    expect(evaluatePredicate(pred({ param: "weather", operator: "eq", value: "rain" }), ctx({ weather: null }))).toBe(false);
  });

  it("temp_band uses a numeric range", () => {
    expect(evaluatePredicate(pred({ param: "temp_band", operator: "between", value: [15, 25] }), ctx({ tempC: 18 }))).toBe(true);
    expect(evaluatePredicate(pred({ param: "temp_band", operator: "between", value: [15, 25] }), ctx({ tempC: 30 }))).toBe(false);
  });

  it("taste_axis compares a named axis", () => {
    const p = pred({ param: "taste_axis", operator: "gte", value: { axis: "active_calm", value: 0.5 } });
    expect(evaluatePredicate(p, ctx())).toBe(true);
    expect(evaluatePredicate(p, ctx({ userAxes: { active_calm: 0.1 } }))).toBe(false);
  });

  it("geo_radius matches within the radius and fails closed without entity coords", () => {
    const near = pred({ param: "geo_radius", operator: "within_km", value: { lat: 51.221, lng: 4.4, km: 0.5 } });
    expect(evaluatePredicate(near, ctx())).toBe(true);
    const far = pred({ param: "geo_radius", operator: "within_km", value: { lat: 52.0, lng: 5.0, km: 0.5 } });
    expect(evaluatePredicate(far, ctx())).toBe(false);
    expect(evaluatePredicate(near, ctx({ entityLat: null, entityLng: null }))).toBe(false);
  });
});

describe("haversineKm", () => {
  it("is ~0 for identical points and positive otherwise", () => {
    expect(haversineKm({ lat: 51.2, lng: 4.4 }, { lat: 51.2, lng: 4.4 })).toBeCloseTo(0, 5);
    expect(haversineKm({ lat: 51.2, lng: 4.4 }, { lat: 51.3, lng: 4.4 })).toBeGreaterThan(10);
  });
});

/* ----------------------- rule-set gate / soft logic ---------------------- */

describe("scoreRuleSet — gates AND soft (entity scope never leaks)", () => {
  it("returns null when a gate fails, regardless of soft matches", () => {
    const rs = set(10, [
      pred({ param: "activity_id", operator: "eq", value: 99, isGate: true }),
      pred({ param: "occasion", operator: "eq", value: "anniversary" }),
    ]);
    expect(scoreRuleSet(rs, ctx())).toBeNull();
  });

  it("returns null when a soft predicate misses", () => {
    const rs = set(10, [pred({ param: "occasion", operator: "eq", value: "birthday" })]);
    expect(scoreRuleSet(rs, ctx())).toBeNull();
  });

  it("returns weight (+ fit) when gates and soft all match", () => {
    const rs = set(10, [
      pred({ param: "activity_id", operator: "eq", value: 42, isGate: true }),
      pred({ param: "occasion", operator: "eq", value: "anniversary" }),
    ]);
    const s = scoreRuleSet(rs, ctx());
    expect(s).not.toBeNull();
    expect(s!).toBeGreaterThanOrEqual(10);
  });

  it("an empty rule-set matches unconditionally (wildcard)", () => {
    expect(scoreRuleSet(set(5, []), ctx())).toBe(5);
  });
});

/* ------------------------- OR across sets, best wins --------------------- */

describe("scoreContentItem — OR across sets, highest-weight set wins", () => {
  it("rainy-romance (weight 20) outranks any-romance (weight 10) when it rains", () => {
    const it1 = item({
      ruleSets: [
        set(10, [pred({ param: "occasion", operator: "eq", value: "anniversary" })], "any romance"),
        set(20, [
          pred({ param: "occasion", operator: "eq", value: "anniversary" }),
          pred({ param: "weather", operator: "eq", value: "rain" }),
        ], "rainy romance"),
      ],
    });
    const clear = scoreContentItem(it1, ctx({ weather: "clear" }));
    const rain = scoreContentItem(it1, ctx({ weather: "rain" }));
    expect(clear).not.toBeNull();
    expect(rain).not.toBeNull();
    expect(rain!).toBeGreaterThan(clear!); // rain unlocks the heavier set
  });

  it("returns null when no rule-set applies", () => {
    const it1 = item({ ruleSets: [set(10, [pred({ param: "occasion", operator: "eq", value: "birthday" })])] });
    expect(scoreContentItem(it1, ctx())).toBeNull();
  });
});

/* --------------------------- rule (b): couple fit ------------------------ */

describe("rule (b) — best couple fit ranks first", () => {
  it("a category the couple loves beats the same targeting on a weak category", () => {
    const strong = item({
      contentId: 100,
      ruleSets: [set(10, [pred({ param: "category", operator: "in", value: ["escape_room"] })])],
    });
    const weak = item({
      contentId: 101,
      ruleSets: [set(10, [pred({ param: "category", operator: "in", value: ["food"] })])],
    });
    const ranked = selectContentForStep([weak, strong], ctx({ categories: ["escape_room", "food"] }));
    expect(ranked[0]!.item.contentId).toBe(100); // escape_room affinity 0.9 > food 0.2
  });
});

/* ------------------------- rule (d): feedback prior ---------------------- */

describe("rule (d) — feedback quality prior", () => {
  it("adds a bonus scaled above neutral, gated by minimum reviews", () => {
    expect(contentFeedbackScore(item({ feedback: { avgScore: 5, count: 10 } }))).toBeGreaterThan(0);
    expect(contentFeedbackScore(item({ feedback: { avgScore: 3, count: 10 } }))).toBe(0); // neutral
    expect(contentFeedbackScore(item({ feedback: { avgScore: 5, count: 1 } }))).toBe(0); // below min
    expect(contentFeedbackScore(item({ feedback: null }))).toBe(0);
  });

  it("a well-reviewed item outranks an unproven equal-targeted one", () => {
    const base = [set(10, [pred({ param: "occasion", operator: "eq", value: "anniversary" })])];
    const loved = item({ contentId: 200, ruleSets: base, feedback: { avgScore: 4.8, count: 25 } });
    const unproven = item({ contentId: 201, ruleSets: base, feedback: null });
    const ranked = selectContentForStep([unproven, loved], ctx());
    expect(ranked[0]!.item.contentId).toBe(200);
  });
});

/* ----------------------- rule (e): uniqueness ---------------------------- */

describe("rule (e) — never repeat an already-experienced element", () => {
  it("excludes items the couple already saw in a prior booking", () => {
    const seen = item({ contentId: 300, ruleSets: [set(50, [])] });
    const fresh = item({ contentId: 301, ruleSets: [set(10, [])] });
    const ranked = selectContentForStep([seen, fresh], ctx({ seenContentIds: new Set([300]) }));
    expect(ranked.map((r) => r.item.contentId)).toEqual([301]); // higher-weight seen item dropped
  });
});

/* --------------------- rule (a): window cap + variety -------------------- */

describe("rule (a) — window cap and kind diversity", () => {
  const ranked = () =>
    selectContentForStep(
      [
        item({ contentId: 1, kind: "fact", ruleSets: [set(40, [])] }),
        item({ contentId: 2, kind: "fact", ruleSets: [set(30, [])] }),
        item({ contentId: 3, kind: "instruction", ruleSets: [set(20, [])] }),
        item({ contentId: 4, kind: "game", ruleSets: [set(10, [])] }),
      ],
      ctx(),
    );

  it(`caps the window at ${MAX_CONTENT_PER_WINDOW} items`, () => {
    expect(planWindowContent(ranked()).length).toBe(MAX_CONTENT_PER_WINDOW);
  });

  it("prefers distinct kinds (no two facts)", () => {
    const picked = planWindowContent(ranked());
    expect(picked[0]!.kind).toBe("fact"); // top-scored
    expect(picked[1]!.kind).not.toBe("fact"); // second is a different flavour
  });

  it("respects a custom max and can disable diversity", () => {
    const picked = planWindowContent(ranked(), { max: 3, diverseKinds: false });
    expect(picked.map((i) => i.contentId)).toEqual([1, 2, 3]); // pure score order
  });
});

/* ------------------- rule (a): positional day-of budget ------------------ */

describe("rule (a) — before / between / after budget", () => {
  it("caps each step per CONTENT_STEP_BUDGET", () => {
    expect(contentBudgetForStep("day_of_reveal")).toBe(1);
    expect(contentBudgetForStep("dayof_post_activity")).toBe(2);
    expect(contentBudgetForStep("dayof_dinner_game_offer")).toBe(1);
    expect(CONTENT_STEP_BUDGET.dayof_post_activity).toBe(MAX_CONTENT_PER_WINDOW);
  });

  it("a single-slot booking gets at most 2 extras (1 before + 1 after)", () => {
    const only = dayOfContentBudget({ hadActivity: true, hadRestaurant: false });
    expect(only.total).toBe(2);
    expect(only.perStep.dayof_post_activity).toBeUndefined(); // no "in between" without both
    const onlyResto = dayOfContentBudget({ hadActivity: false, hadRestaurant: true });
    expect(onlyResto.total).toBe(2);
  });

  it("an activity+restaurant booking gets at most 4 (1 + 2 + 1)", () => {
    const both = dayOfContentBudget({ hadActivity: true, hadRestaurant: true });
    expect(both.total).toBe(4);
    expect(both.perStep).toEqual({
      day_of_reveal: 1,
      dayof_post_activity: 2,
      dayof_dinner_game_offer: 1,
    });
  });

  it("a booking with no slots gets nothing", () => {
    expect(dayOfContentBudget({ hadActivity: false, hadRestaurant: false }).total).toBe(0);
  });
});

/* ---------------- rule (d): overall-score attribution -------------------- */

describe("attributeExperienceScoreToContent", () => {
  it("attributes the overall Novel Experience score to each delivered item", () => {
    expect(attributeExperienceScoreToContent(4, [10, 11, 12])).toEqual([
      { contentId: 10, score: 4 },
      { contentId: 11, score: 4 },
      { contentId: 12, score: 4 },
    ]);
  });

  it("dedupes repeated content ids", () => {
    expect(attributeExperienceScoreToContent(5, [10, 10, 11])).toEqual([
      { contentId: 10, score: 5 },
      { contentId: 11, score: 5 },
    ]);
  });

  it("rejects an out-of-range score", () => {
    expect(() => attributeExperienceScoreToContent(0, [1])).toThrow(/1–5/);
    expect(() => attributeExperienceScoreToContent(6, [1])).toThrow(/1–5/);
  });

  it("high overall scores lift delivered items in future ranking (rule d loop)", () => {
    // Two equally-targeted items; one accrued a great overall score last time.
    const base = [set(10, [pred({ param: "occasion", operator: "eq", value: "anniversary" })])];
    const attributed = attributeExperienceScoreToContent(5, [700]);
    const loved = item({
      contentId: 700,
      ruleSets: base,
      feedback: { avgScore: attributed[0]!.score, count: MAX_CONTENT_PER_WINDOW },
    });
    const unproven = item({ contentId: 701, ruleSets: base, feedback: null });
    const ranked = selectContentForStep([unproven, loved], ctx());
    expect(ranked[0]!.item.contentId).toBe(700);
  });
});

/* --------------------------- fallback ladder ----------------------------- */

describe("pickContentForStep — fallback ladder", () => {
  it("returns the best targeted item when one matches", () => {
    const matched = item({ contentId: 400, ruleSets: [set(10, [pred({ param: "occasion", operator: "eq", value: "anniversary" })])] });
    const pick = pickContentForStep([matched], ctx());
    expect(pick.item?.contentId).toBe(400);
    expect(pick.fellBackToDefault).toBe(false);
  });

  it("falls back to an approved default when nothing targets the booking", () => {
    const miss = item({ contentId: 401, ruleSets: [set(10, [pred({ param: "occasion", operator: "eq", value: "birthday" })])] });
    const def = item({ contentId: 402, isDefault: true, ruleSets: [] });
    const pick = pickContentForStep([miss, def], ctx());
    expect(pick.item?.contentId).toBe(402);
    expect(pick.fellBackToDefault).toBe(true);
  });

  it("prefers an UNSEEN default over a seen one", () => {
    const seenDef = item({ contentId: 403, isDefault: true, ruleSets: [] });
    const freshDef = item({ contentId: 404, isDefault: true, ruleSets: [] });
    const pick = pickContentForStep([seenDef, freshDef], ctx({ seenContentIds: new Set([403]) }));
    expect(pick.item?.contentId).toBe(404);
  });

  it("returns null (→ static template) when there is nothing at all", () => {
    const miss = item({ contentId: 405, ruleSets: [set(10, [pred({ param: "occasion", operator: "eq", value: "birthday" })])] });
    const pick = pickContentForStep([miss], ctx());
    expect(pick.item).toBeNull();
    expect(pick.fellBackToDefault).toBe(false);
  });
});

/* --------------------- status / trigger filtering ------------------------ */

describe("selection safety filters", () => {
  it("never selects a draft or archived item", () => {
    const draft = item({ contentId: 500, status: "draft", ruleSets: [set(99, [])] });
    const archived = item({ contentId: 501, status: "archived", ruleSets: [set(99, [])] });
    expect(selectContentForStep([draft, archived], ctx())).toEqual([]);
  });

  it("only considers items for the current trigger", () => {
    const other = item({ contentId: 502, sequenceTrigger: "day_of_reveal", ruleSets: [set(99, [])] });
    expect(selectContentForStep([other], ctx({ trigger: "dayof_post_activity" }))).toEqual([]);
  });

  it("assertContentSendable throws on a non-approved item", () => {
    expect(() => assertContentSendable(item({ status: "draft" }))).toThrow(/not "approved"/);
    expect(() => assertContentSendable(item({ status: "approved" }))).not.toThrow();
  });
});

/* ------------------------------ rendering -------------------------------- */

describe("renderContentBody", () => {
  it("picks the language, with EN fallback when NL is blank", () => {
    expect(renderContentBody(item({ bodyNl: "Hallo", bodyEn: "Hi" }), "nl")).toBe("Hallo");
    expect(renderContentBody(item({ bodyNl: "Hallo", bodyEn: "Hi" }), "en")).toBe("Hi");
    expect(renderContentBody(item({ bodyNl: "", bodyEn: "Hi" }), "nl")).toBe("Hi");
  });
});
