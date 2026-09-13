import { describe, it, expect } from "vitest";
import {
  SCORE_WEIGHTS,
  FRESHNESS_DAYS,
  WEATHER_OUTDOOR_PENALTY,
  DIVERSITY_REPEAT_PENALTY,
} from "@novel/shared";
import {
  cosine,
  axisAlignment,
  scoreCandidate,
  outdoorWeatherPenalty,
  diversityPenalty,
} from "../matching/score.js";
import { ACTIVITIES, PARTNERS, ANTWERP_CENTER } from "@novel/db/fixtures/antwerp";

// ── Verify weights match PRD §6.2 ────────────────────────────────────────────

describe("SCORE_WEIGHTS", () => {
  it("tasteCosine weight = 0.40", () => expect(SCORE_WEIGHTS.tasteCosine).toBe(0.4));
  it("axisAlignment weight = 0.30", () => expect(SCORE_WEIGHTS.axisAlignment).toBe(0.3));
  // Operator amendment 2026-07-08: distance is a HARD GATE (filters.ts), not
  // a score component — its released 0.15 moved to feedback (RATING_MATCH_BONUS).
  it("distanceFactor weight = 0 (hard gate only)", () => expect(SCORE_WEIGHTS.distanceFactor).toBe(0));
  it("categoryStrength weight = 0.15", () => expect(SCORE_WEIGHTS.categoryStrength).toBe(0.15));
  it("freshnessBonus weight = 0.05", () => expect(SCORE_WEIGHTS.freshnessBonus).toBe(0.05));
  it("weights sum to 0.90 (+0.15 feedback = 1.05 additive cap)", () => {
    const sum =
      SCORE_WEIGHTS.tasteCosine +
      SCORE_WEIGHTS.axisAlignment +
      SCORE_WEIGHTS.distanceFactor +
      SCORE_WEIGHTS.categoryStrength +
      SCORE_WEIGHTS.freshnessBonus;
    expect(sum).toBeCloseTo(0.9, 10);
  });
});

// ── cosine similarity ─────────────────────────────────────────────────────────

describe("cosine", () => {
  it("identical vectors → 1", () => {
    const v = { art: 0.9, creative: 0.8 };
    expect(cosine(v, v)).toBeCloseTo(1, 5);
  });

  it("orthogonal vectors → 0", () => {
    expect(cosine({ a: 1 }, { b: 1 })).toBeCloseTo(0, 5);
  });

  it("empty user vector → 0", () => {
    expect(cosine({}, { art: 0.9 })).toBe(0);
  });

  it("empty entity vector → 0", () => {
    expect(cosine({ art: 0.9 }, {})).toBe(0);
  });

  it("partial overlap produces value in (0,1)", () => {
    const result = cosine({ art: 0.9, creative: 0.8 }, { art: 0.5, music: 0.9 });
    expect(result).toBeGreaterThan(0);
    expect(result).toBeLessThan(1);
  });

  it("all-zero user vector → 0 (zero magnitude path)", () => {
    expect(cosine({ art: 0, music: 0 }, { art: 0.9, music: 0.5 })).toBe(0);
  });

  it("all-zero entity vector → 0 (zero magnitude path)", () => {
    expect(cosine({ art: 0.9 }, { art: 0, music: 0 })).toBe(0);
  });
});

// ── axisAlignment ─────────────────────────────────────────────────────────────

describe("axisAlignment", () => {
  it("identical axes → 1.0", () => {
    const axes = {
      active_calm: 0.5,
      handson_spectator: -0.3,
      novelty_comfort: 0.1,
      heady_sensory: 0.7,
      lively_intimate: -0.5,
    };
    expect(axisAlignment(axes, axes)).toBeCloseTo(1, 5);
  });

  it("opposite extremes → 0.0", () => {
    const user = {
      active_calm: 1,
      handson_spectator: 1,
      novelty_comfort: 1,
      heady_sensory: 1,
      lively_intimate: 1,
    };
    const entity = {
      active_calm: -1,
      handson_spectator: -1,
      novelty_comfort: -1,
      heady_sensory: -1,
      lively_intimate: -1,
    };
    expect(axisAlignment(user, entity)).toBeCloseTo(0, 5);
  });

  it("zero user vs entity axes → 0.5 per axis → mean = 0.5", () => {
    // |0 - 1| / 2 = 0.5, so 1 - 0.5 = 0.5 for each axis
    const user = {
      active_calm: 0,
      handson_spectator: 0,
      novelty_comfort: 0,
      heady_sensory: 0,
      lively_intimate: 0,
    };
    const entity = {
      active_calm: 1,
      handson_spectator: 1,
      novelty_comfort: 1,
      heady_sensory: 1,
      lively_intimate: 1,
    };
    expect(axisAlignment(user, entity)).toBeCloseTo(0.5, 5);
  });
});

// ── scoreCandidate deterministic fixture test ─────────────────────────────────

describe("scoreCandidate", () => {
  it("produces a deterministic score for paint activity fixture", () => {
    // Fixture: a_paint — Atelier Lumière (createdDaysAgo: 400 → NOT fresh)
    const paintActivity = ACTIVITIES.find((a) => a.key === "a_paint")!;
    const atelierPartner = PARTNERS.find((p) => p.key === "p_atelier")!;

    const userCategoryVector = { art: 1.0, creative: 1.0 };
    const userAxes = {
      active_calm: -0.4,
      handson_spectator: 0.7,
      novelty_comfort: 0.3,
      heady_sensory: 0.5,
      lively_intimate: -0.3,
    };
    const maxDistanceKm = 50;

    const distKm = haversineKm(ANTWERP_CENTER, { lat: paintActivity.lat, lng: paintActivity.lng });

    // Manually compute expected score:
    // tasteCosine: cosine({art:1,creative:1}, {art:0.9,creative:0.8,romance:0.6})
    //   dot = 1*0.9 + 1*0.8 = 1.7
    //   magA = sqrt(1+1) = sqrt(2), magB = sqrt(0.81+0.64+0.36) = sqrt(1.81)
    //   cosine = 1.7 / (sqrt(2) * sqrt(1.81)) = 1.7 / sqrt(3.62) ≈ 1.7 / 1.9027 ≈ 0.8934
    // axisAlignment: axes match exactly → 1.0
    // distanceFactor: clamp(1 - distKm/50, 0, 1) — small dist → near 1
    // categoryStrength: no chosenCategory → 0.1
    // freshnessBonus: 400 days > 30 → 0

    const partnerCreatedAt = new Date(Date.now() - atelierPartner.createdDaysAgo * 24 * 60 * 60 * 1000);

    const result = scoreCandidate({
      userCategoryVector,
      entityCategoryVector: paintActivity.categoryVector,
      userAxes,
      entityAxes: paintActivity.axisScores,
      distanceKm: distKm,
      maxDistanceKm,
      categoryWeight: null,
      partnerCreatedAt,
    });

    // No freshness bonus (400 days old)
    expect(result.freshnessBonus).toBe(0);
    // tasteCosine in range
    expect(result.tasteCosine).toBeGreaterThan(0.85);
    expect(result.tasteCosine).toBeLessThan(1);
    // axisAlignment should be 1.0 (axes match user exactly)
    expect(result.axisAlignmentVal).toBeCloseTo(1, 5);
    // categoryStrength is default 0.1
    expect(result.categoryStrength).toBe(0.1);
    // Score is reasonable
    expect(result.score).toBeGreaterThan(0.5);
    expect(result.score).toBeLessThanOrEqual(1.05);
  });

  it("fresh partner (< FRESHNESS_DAYS) gets bonus", () => {
    // p_kayak: createdDaysAgo: 12 → fresh
    const kayakActivity = ACTIVITIES.find((a) => a.key === "a_kayak")!;
    const kayakPartner = PARTNERS.find((p) => p.key === "p_kayak")!;
    const partnerCreatedAt = new Date(Date.now() - kayakPartner.createdDaysAgo * 24 * 60 * 60 * 1000);

    expect(kayakPartner.createdDaysAgo).toBeLessThan(FRESHNESS_DAYS);

    const result = scoreCandidate({
      userCategoryVector: { adventure: 1 },
      entityCategoryVector: kayakActivity.categoryVector,
      userAxes: kayakActivity.axisScores,
      entityAxes: kayakActivity.axisScores,
      distanceKm: 1,
      maxDistanceKm: 50,
      categoryWeight: null,
      partnerCreatedAt,
    });

    expect(result.freshnessBonus).toBe(SCORE_WEIGHTS.freshnessBonus);
  });
});

// ── outdoorWeatherPenalty (NOVA-253) ─────────────────────────────────────────

describe("outdoorWeatherPenalty", () => {
  it("outdoor + poor forecast → WEATHER_OUTDOOR_PENALTY", () => {
    expect(outdoorWeatherPenalty(true, true)).toBe(WEATHER_OUTDOOR_PENALTY);
  });

  it("outdoor + clear forecast → 0 (no penalty)", () => {
    expect(outdoorWeatherPenalty(true, false)).toBe(0);
  });

  it("indoor + poor forecast → 0 (no penalty)", () => {
    expect(outdoorWeatherPenalty(false, true)).toBe(0);
  });

  it("indoor + clear → 0", () => {
    expect(outdoorWeatherPenalty(false, false)).toBe(0);
  });

  it("accepts a custom penalty magnitude", () => {
    expect(outdoorWeatherPenalty(true, true, -0.2)).toBe(-0.2);
  });
});

// ── diversityPenalty (NOVA-253) ───────────────────────────────────────────────

describe("diversityPenalty", () => {
  it("empty chain → 0", () => {
    expect(diversityPenalty({ adventure: 0.9, outdoor: 0.8 }, ["french"], [], [])).toBe(0);
  });

  it("no overlap → 0", () => {
    expect(
      diversityPenalty(
        { art: 0.9, creative: 0.8 },
        ["italian"],
        ["adventure", "outdoor"],
        ["french"]
      )
    ).toBe(0);
  });

  it("one category repeat → 1× DIVERSITY_REPEAT_PENALTY", () => {
    // "outdoor" is in both entityCategoryVector and chainCategories
    expect(
      diversityPenalty({ adventure: 0.9, outdoor: 0.8 }, [], ["outdoor"], [])
    ).toBe(DIVERSITY_REPEAT_PENALTY);
  });

  it("one cuisine repeat → 1× DIVERSITY_REPEAT_PENALTY", () => {
    expect(diversityPenalty({}, ["french"], [], ["french"])).toBe(DIVERSITY_REPEAT_PENALTY);
  });

  it("category + cuisine both repeat → 2× DIVERSITY_REPEAT_PENALTY", () => {
    expect(
      diversityPenalty({ outdoor: 0.8 }, ["french"], ["outdoor"], ["french"])
    ).toBeCloseTo(2 * DIVERSITY_REPEAT_PENALTY, 10);
  });

  it("caps at 4× penalty regardless of how many collisions", () => {
    // 5 category repeats should not exceed 4× cap
    const entity = { a: 1, b: 1, c: 1, d: 1, e: 1 };
    const chain = ["a", "b", "c", "d", "e"];
    expect(diversityPenalty(entity, [], chain, [])).toBe(4 * DIVERSITY_REPEAT_PENALTY);
  });
});

// ── scoreCandidate — weather + diversity integration ─────────────────────────

describe("scoreCandidate — weather and diversity adjustments", () => {
  const baseInput = {
    userCategoryVector: { adventure: 1.0 },
    entityCategoryVector: { adventure: 0.9, outdoor: 0.9 },
    userAxes: { active_calm: 0.8, handson_spectator: 0.8, novelty_comfort: 0.6, heady_sensory: 0.4, lively_intimate: 0.1 },
    entityAxes: { active_calm: 0.8, handson_spectator: 0.8, novelty_comfort: 0.6, heady_sensory: 0.4, lively_intimate: 0.1 },
    distanceKm: 2,
    maxDistanceKm: 50,
    categoryWeight: null,
    partnerCreatedAt: new Date(Date.now() - 400 * 24 * 60 * 60 * 1000), // old, no freshness
  };

  it("outdoor + poor forecast receives weatherPenaltyVal = WEATHER_OUTDOOR_PENALTY", () => {
    const result = scoreCandidate({ ...baseInput, isOutdoor: true, forecastPoor: true });
    expect(result.weatherPenaltyVal).toBe(WEATHER_OUTDOOR_PENALTY);
  });

  it("outdoor + clear forecast → weatherPenaltyVal = 0", () => {
    const result = scoreCandidate({ ...baseInput, isOutdoor: true, forecastPoor: false });
    expect(result.weatherPenaltyVal).toBe(0);
  });

  it("indoor + poor forecast → weatherPenaltyVal = 0", () => {
    const result = scoreCandidate({ ...baseInput, isOutdoor: false, forecastPoor: true });
    expect(result.weatherPenaltyVal).toBe(0);
  });

  it("omitting isOutdoor/forecastPoor → both penalties = 0 (defaults)", () => {
    const result = scoreCandidate(baseInput);
    expect(result.weatherPenaltyVal).toBe(0);
    expect(result.diversityPenaltyVal).toBe(0);
  });

  it("outdoor with chain repeat → combined penalty lowers score vs clean candidate", () => {
    const clean = scoreCandidate({ ...baseInput, isOutdoor: true, forecastPoor: false });
    const penalized = scoreCandidate({
      ...baseInput,
      isOutdoor: true,
      forecastPoor: true,
      chainCategories: ["outdoor"],
    });
    expect(penalized.score).toBeLessThan(clean.score);
    expect(penalized.weatherPenaltyVal).toBe(WEATHER_OUTDOOR_PENALTY);
    expect(penalized.diversityPenaltyVal).toBe(DIVERSITY_REPEAT_PENALTY);
  });

  it("tie-break: identical candidates differ when one is outdoor in poor weather", () => {
    // Two otherwise-identical activities; one is outdoor, one is indoor.
    // Under poor forecast, the outdoor one should rank lower.
    const indoorScore = scoreCandidate({ ...baseInput, isOutdoor: false, forecastPoor: true });
    const outdoorScore = scoreCandidate({ ...baseInput, isOutdoor: true, forecastPoor: true });
    expect(outdoorScore.score).toBeLessThan(indoorScore.score);
    expect(indoorScore.score - outdoorScore.score).toBeCloseTo(
      Math.abs(WEATHER_OUTDOOR_PENALTY),
      10
    );
  });
});

// helper exported from score module used above
function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}
