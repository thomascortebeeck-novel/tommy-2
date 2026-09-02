import { describe, it, expect } from "vitest";
import { deriveRationaleTags, type RationaleInput } from "../matching/rationale.js";
import type { MatchScoreBreakdown } from "../matching/match-score.js";

/** Minimal passing breakdown — all signals neutral / zero. */
function baseBreakdown(overrides: Partial<MatchScoreBreakdown> = {}): MatchScoreBreakdown {
  return {
    score: 0.5,
    tasteCosine: 0.3,
    axisAlignmentVal: 0.6,
    distanceFactor: 0.5,
    categoryStrength: 0.1,
    freshnessBonus: 0,
    weatherPenaltyVal: 0,
    diversityPenaltyVal: 0,
    occasionBonusVal: 0,
    ratingBonusVal: 0,
    allergyBonusVal: 0,
    total: 0.5,
    ...overrides,
  };
}

function input(
  scoreOverrides: Partial<MatchScoreBreakdown> = {},
  rest: Partial<Omit<RationaleInput, "score">> = {}
): RationaleInput {
  return {
    score: baseBreakdown(scoreOverrides),
    dietaryRestrictions: [],
    forecastChecked: false,
    ...rest,
  };
}

// ── close-by ──────────────────────────────────────────────────────────────────

describe("close-by tag", () => {
  it("fires when distanceFactor >= 0.75", () => {
    expect(deriveRationaleTags(input({ distanceFactor: 0.75 }))).toContain("close-by");
    expect(deriveRationaleTags(input({ distanceFactor: 1.0 }))).toContain("close-by");
  });

  it("does not fire when distanceFactor < 0.75", () => {
    expect(deriveRationaleTags(input({ distanceFactor: 0.74 }))).not.toContain("close-by");
    expect(deriveRationaleTags(input({ distanceFactor: 0.0 }))).not.toContain("close-by");
  });
});

// ── fits-your-vibe ────────────────────────────────────────────────────────────

describe("fits-your-vibe tag", () => {
  it("fires on strong axis alignment (>= 0.70)", () => {
    expect(deriveRationaleTags(input({ axisAlignmentVal: 0.70 }))).toContain("fits-your-vibe");
    expect(deriveRationaleTags(input({ axisAlignmentVal: 0.95 }))).toContain("fits-your-vibe");
  });

  it("fires on strong taste cosine (>= 0.55)", () => {
    expect(deriveRationaleTags(input({ tasteCosine: 0.55 }))).toContain("fits-your-vibe");
    expect(deriveRationaleTags(input({ tasteCosine: 1.0 }))).toContain("fits-your-vibe");
  });

  it("fires when occasion bonus was applied", () => {
    expect(deriveRationaleTags(input({ occasionBonusVal: 0.05 }))).toContain("fits-your-vibe");
  });

  it("fires when the per-slot category pick matched (categoryStrength >= 0.5)", () => {
    expect(deriveRationaleTags(input({ categoryStrength: 0.5 }))).toContain("fits-your-vibe");
    expect(deriveRationaleTags(input({ categoryStrength: 1 }))).toContain("fits-your-vibe");
  });

  it("does NOT fire on weak alignment with no bonuses (incl. the 0.1 no-pick category floor)", () => {
    const tags = deriveRationaleTags(input({
      axisAlignmentVal: 0.65,
      tasteCosine: 0.40,
      occasionBonusVal: 0,
      categoryStrength: 0.1,
    }));
    expect(tags).not.toContain("fits-your-vibe");
  });
});

// ── weather-smart ─────────────────────────────────────────────────────────────

describe("weather-smart tag", () => {
  it("fires when forecast was checked and weather is good", () => {
    const tags = deriveRationaleTags(input({}, { forecastChecked: true, forecastPoor: false }));
    expect(tags).toContain("weather-smart");
  });

  it("does NOT fire when forecast is poor", () => {
    const tags = deriveRationaleTags(input({}, { forecastChecked: true, forecastPoor: true }));
    expect(tags).not.toContain("weather-smart");
  });

  it("does NOT fire when forecast was not checked (no weather data)", () => {
    const tags = deriveRationaleTags(input({}, { forecastChecked: false }));
    expect(tags).not.toContain("weather-smart");
  });

  it("does NOT fire when forecastPoor is omitted and forecastChecked is false", () => {
    const tags = deriveRationaleTags(input({}, { forecastChecked: false }));
    expect(tags).not.toContain("weather-smart");
  });
});

// ── dietary-matched ───────────────────────────────────────────────────────────

describe("dietary-matched tag", () => {
  it("fires when user has any dietary restriction", () => {
    const tags = deriveRationaleTags(input({}, { dietaryRestrictions: ["vegan"] }));
    expect(tags).toContain("dietary-matched");
  });

  it("fires with multiple restrictions", () => {
    const tags = deriveRationaleTags(input({}, { dietaryRestrictions: ["halal", "gluten-free"] }));
    expect(tags).toContain("dietary-matched");
  });

  it("does NOT fire when restrictions list is empty", () => {
    const tags = deriveRationaleTags(input({}, { dietaryRestrictions: [] }));
    expect(tags).not.toContain("dietary-matched");
  });
});

// ── popular-pick ──────────────────────────────────────────────────────────────

describe("popular-pick tag", () => {
  it("fires when ratingBonusVal > 0", () => {
    expect(deriveRationaleTags(input({ ratingBonusVal: 0.03 }))).toContain("popular-pick");
    expect(deriveRationaleTags(input({ ratingBonusVal: 0.05 }))).toContain("popular-pick");
  });

  it("does NOT fire when ratingBonusVal is zero (below review threshold or neutral rating)", () => {
    expect(deriveRationaleTags(input({ ratingBonusVal: 0 }))).not.toContain("popular-pick");
  });
});

// ── new-arrival ───────────────────────────────────────────────────────────────

describe("new-arrival tag", () => {
  it("fires when freshnessBonus > 0 (partner joined recently)", () => {
    expect(deriveRationaleTags(input({ freshnessBonus: 0.05 }))).toContain("new-arrival");
  });

  it("does NOT fire when freshnessBonus is zero (established venue)", () => {
    expect(deriveRationaleTags(input({ freshnessBonus: 0 }))).not.toContain("new-arrival");
  });
});

// ── edge cases ────────────────────────────────────────────────────────────────

describe("edge cases", () => {
  it("returns empty array when no signal fires (neutral match)", () => {
    const tags = deriveRationaleTags({
      score: baseBreakdown({
        distanceFactor: 0.5,
        axisAlignmentVal: 0.6,
        tasteCosine: 0.3,
        occasionBonusVal: 0,
        ratingBonusVal: 0,
        freshnessBonus: 0,
      }),
      dietaryRestrictions: [],
      forecastChecked: false,
    });
    expect(tags).toHaveLength(0);
  });

  it("returns all six tags when every signal fires", () => {
    const tags = deriveRationaleTags({
      score: baseBreakdown({
        distanceFactor: 1.0,
        axisAlignmentVal: 0.95,
        tasteCosine: 0.8,
        occasionBonusVal: 0.05,
        ratingBonusVal: 0.05,
        freshnessBonus: 0.05,
      }),
      dietaryRestrictions: ["vegan"],
      forecastChecked: true,
      forecastPoor: false,
    });
    expect(tags).toContain("close-by");
    expect(tags).toContain("fits-your-vibe");
    expect(tags).toContain("weather-smart");
    expect(tags).toContain("dietary-matched");
    expect(tags).toContain("popular-pick");
    expect(tags).toContain("new-arrival");
    expect(tags).toHaveLength(6);
  });

  it("conflicting prefs: poor weather suppresses weather-smart even with good taste alignment", () => {
    const tags = deriveRationaleTags({
      score: baseBreakdown({ axisAlignmentVal: 0.9 }),
      dietaryRestrictions: [],
      forecastChecked: true,
      forecastPoor: true,
    });
    expect(tags).toContain("fits-your-vibe");
    expect(tags).not.toContain("weather-smart");
  });

  it("no weather data does not affect other tags", () => {
    const tags = deriveRationaleTags({
      score: baseBreakdown({ distanceFactor: 0.9, ratingBonusVal: 0.04 }),
      dietaryRestrictions: ["lactose-free"],
      forecastChecked: false,
    });
    expect(tags).toContain("close-by");
    expect(tags).toContain("popular-pick");
    expect(tags).toContain("dietary-matched");
    expect(tags).not.toContain("weather-smart");
  });

  it("does not mutate the input score object", () => {
    const breakdown = baseBreakdown({ distanceFactor: 0.9 });
    const scoreRef = breakdown;
    deriveRationaleTags({ score: breakdown, dietaryRestrictions: [], forecastChecked: false });
    expect(breakdown).toBe(scoreRef);
  });
});

// ── accessibility-matched (spec G3, 2026-07-23) ──────────────────────────────

describe("accessibility-matched tag", () => {
  it("fires when the venue's flags cover ALL profile need flags", () => {
    expect(
      deriveRationaleTags(
        input({}, {
          profileNeedFlags: ["no_animals", "pregnancy_friendly"],
          candidateAccessibilityFlags: ["no_animals", "pregnancy_friendly", "step_free"],
        })
      )
    ).toContain("accessibility-matched");
  });

  it("does not fire for an untagged venue (soft signal — never an exclusion)", () => {
    expect(
      deriveRationaleTags(
        input({}, {
          profileNeedFlags: ["no_animals"],
          candidateAccessibilityFlags: [],
        })
      )
    ).not.toContain("accessibility-matched");
  });

  it("does not fire on partial coverage or when the user has no profile needs", () => {
    expect(
      deriveRationaleTags(
        input({}, {
          profileNeedFlags: ["no_animals", "vision_impaired_friendly"],
          candidateAccessibilityFlags: ["no_animals"],
        })
      )
    ).not.toContain("accessibility-matched");
    expect(
      deriveRationaleTags(
        input({}, { profileNeedFlags: [], candidateAccessibilityFlags: ["no_animals"] })
      )
    ).not.toContain("accessibility-matched");
  });
});
