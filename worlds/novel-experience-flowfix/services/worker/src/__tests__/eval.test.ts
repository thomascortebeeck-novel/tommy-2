/**
 * Matching-quality eval regression (NOVA-19).
 *
 * Asserts the shipped DEFAULT_MATCH_WEIGHTS clear the precision/coverage bars on
 * the labeled quiz→ideal fixture set, that the harness DETECTS degradation when
 * weights are perturbed (so it can guard tuning), and that the config layer
 * (env overrides, occasion signal) behaves as specified.
 */
import { describe, it, expect } from "vitest";
import { MATCH_EVAL_TARGETS, OCCASION_THEME_AFFINITY } from "@novel/shared";
import { evaluate } from "../matching/eval/harness.js";
import { EVAL_POOL, EVAL_CASES } from "../matching/eval/fixtures.js";
import {
  DEFAULT_MATCH_WEIGHTS,
  loadMatchWeights
} from "../matching/match-weights.js";
import { occasionBonus, scoreMatch } from "../matching/match-score.js";

const k = MATCH_EVAL_TARGETS.k;

describe("eval harness — shipped weights", () => {
  const report = evaluate(EVAL_CASES, EVAL_POOL, DEFAULT_MATCH_WEIGHTS, { k });

  it("covers every labeled case (≥1 eligible candidate each)", () => {
    expect(report.coverage).toBeGreaterThanOrEqual(MATCH_EVAL_TARGETS.minCoverage);
  });

  it(`meets precision@1 target (≥${MATCH_EVAL_TARGETS.minPrecisionAt1})`, () => {
    expect(report.precisionAt1).toBeGreaterThanOrEqual(MATCH_EVAL_TARGETS.minPrecisionAt1);
  });

  it(`meets precision@${k} target (≥${MATCH_EVAL_TARGETS.minPrecisionAtK})`, () => {
    expect(report.precisionAtK).toBeGreaterThanOrEqual(MATCH_EVAL_TARGETS.minPrecisionAtK);
  });

  it("ranks every ideal experience #1 for its case", () => {
    for (const c of report.perCase) {
      expect.soft(c.hitAt1, `${c.id}: top=${c.topKey} ideal=${c.idealKeys}`).toBe(true);
    }
  });
});

describe("eval harness — detects weight degradation", () => {
  it("zeroing taste + axis weights lowers precision@1 below the shipped score", () => {
    const shipped = evaluate(EVAL_CASES, EVAL_POOL, DEFAULT_MATCH_WEIGHTS, { k });
    const broken = evaluate(
      EVAL_CASES,
      EVAL_POOL,
      { ...DEFAULT_MATCH_WEIGHTS, tasteCosine: 0, axisAlignment: 0 },
      { k }
    );
    expect(broken.precisionAt1).toBeLessThan(shipped.precisionAt1);
  });
});

describe("config-driven weights", () => {
  it("defaults to the shipped weights when no env overrides are present", () => {
    expect(loadMatchWeights({})).toEqual(DEFAULT_MATCH_WEIGHTS);
  });

  it("applies a MATCH_W_* override without code edits", () => {
    const w = loadMatchWeights({ MATCH_W_OCCASION_BONUS: "0.2" });
    expect(w.occasionBonus).toBe(0.2);
    expect(w.tasteCosine).toBe(DEFAULT_MATCH_WEIGHTS.tasteCosine);
  });

  it("ignores malformed / negative override values", () => {
    const w = loadMatchWeights({ MATCH_W_OCCASION_BONUS: "nope", MATCH_W_RATING_BONUS: "-1" });
    expect(w.occasionBonus).toBe(DEFAULT_MATCH_WEIGHTS.occasionBonus);
    expect(w.ratingBonus).toBe(DEFAULT_MATCH_WEIGHTS.ratingBonus);
  });
});

describe("occasion signal", () => {
  it("rewards candidates whose tags fit the occasion affinity", () => {
    const affinity = OCCASION_THEME_AFFINITY["anniversary"]!; // ["cozy","foodie"]
    expect(occasionBonus("anniversary", [affinity[0]!], 0.05)).toBe(0.05);
  });

  it("is neutral when no occasion, unknown occasion, or no tag overlap", () => {
    expect(occasionBonus(null, ["cozy"], 0.05)).toBe(0);
    expect(occasionBonus("not-a-real-occasion", ["cozy"], 0.05)).toBe(0);
    expect(occasionBonus("anniversary", ["adventurous"], 0.05)).toBe(0);
  });

  it("scoreMatch adds the occasion bonus into the total", () => {
    const base = {
      userCategoryVector: { art: 1 },
      entityCategoryVector: { art: 1 },
      userAxes: { active_calm: 0 },
      entityAxes: { active_calm: 0 },
      distanceKm: 1,
      maxDistanceKm: 50,
      categoryWeight: null,
      partnerCreatedAt: new Date(Date.now() - 400 * 24 * 60 * 60 * 1000),
      entityThemeTags: ["cozy"]
    };
    const withOcc = scoreMatch({ ...base, occasion: "anniversary" });
    const without = scoreMatch({ ...base, occasion: null });
    expect(withOcc.occasionBonusVal).toBeGreaterThan(0);
    expect(withOcc.total).toBeCloseTo(without.total + withOcc.occasionBonusVal, 10);
  });
});
