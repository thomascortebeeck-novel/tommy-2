/**
 * Offline matching-quality eval harness (NOVA-19).
 *
 * Given a labeled set of quiz→ideal-experience cases and a candidate pool, this
 * runs the REAL pipeline — `filterCandidate` (eligibility gates) → `scoreMatch`
 * (weighted scoring) → `rankCandidates` (sort/cap) — under a supplied weight set
 * and reports precision@1, precision@k and coverage. It does NOT touch a DB or
 * network: it is a pure function of (cases, pool, weights), so weight changes can
 * be measured deterministically and a regression test can assert thresholds.
 */
import { splitUserRestrictions } from "@novel/shared";
import { haversineKm } from "../geo.js";
import { filterCandidate, type FilterContext } from "../filters.js";
import { scoreMatch, type RatingAggregate } from "../match-score.js";
import { rankCandidates, type ScoredCandidate } from "../rank.js";
import { DEFAULT_MATCH_WEIGHTS, type MatchWeights } from "../match-weights.js";
import type { ForecastResult } from "../weather.js";

/** A candidate experience in the eval pool (mirrors the fixtures' shape). */
export interface EvalCandidate {
  key: string;
  slotType: "activity" | "restaurant";
  lat: number;
  lng: number;
  priceTier: number;
  capacityMin?: number;
  capacityMax: number;
  weatherSensitive?: boolean;
  indoorOutdoor?: "indoor" | "outdoor";
  accessibilityFlags: string[];
  foodTypes?: string[];
  /** Restriction model: diets the venue accommodates (defaults to foodTypes). */
  dietaryOptions?: string[];
  /** Restriction model: hazards the activity contains. */
  exposureTags?: string[];
  /** Restriction model: minimum age for the experience. */
  minAge?: number | null;
  axisScores: Record<string, number>;
  categoryVector: Record<string, number>;
  themeTags: string[];
  /** Strength of the chosen category for this candidate, if relevant. */
  categoryWeight?: number | null;
  partnerCreatedAt: Date;
  rating?: RatingAggregate;
}

/** The quiz/booking signals for one eval case. */
export interface EvalQuiz {
  axes: Record<string, number>;
  categoryVector: Record<string, number>;
  themePreferences: string[];
  occasion?: string | null;
  budgetTier: number;
  accessibilityNeeds: string[];
  groupSize: number;
  travelMode?: "car" | "public" | "walk";
  maxDistanceKm?: number;
  homeLat: number;
  homeLng: number;
  /** Legacy field: dietary/allergy slugs, translated onto the new axes below. */
  cuisineBlocklist?: string[];
  /** Restriction model: exposures the user avoids (defaults from cuisineBlocklist). */
  avoidedExposures?: string[];
  /** Restriction model: diets the user requires (defaults from cuisineBlocklist). */
  dietaryRequirements?: string[];
  /** Restriction model: user's age for the min_age gate. */
  userAge?: number | null;
  forecast?: ForecastResult;
}

/** A labeled quiz→ideal-experience pair. */
export interface LabeledCase {
  id: string;
  description?: string;
  quiz: EvalQuiz;
  /** Acceptable "ideal" experience keys (any one counts as a hit). */
  idealKeys: string[];
}

export interface CaseResult {
  id: string;
  topKey: string | null;
  idealKeys: string[];
  /** 1-based rank of the best-ranked ideal key, or null if none eligible/ranked. */
  rankOfIdeal: number | null;
  eligibleCount: number;
  hitAt1: boolean;
  hitAtK: boolean;
}

export interface EvalReport {
  cases: number;
  k: number;
  /** Fraction of cases whose top-ranked candidate is an ideal. */
  precisionAt1: number;
  /** Fraction of cases whose ideal appears within the top-k. */
  precisionAtK: number;
  /** Fraction of cases that produced ≥1 eligible candidate. */
  coverage: number;
  perCase: CaseResult[];
}

export interface EvalOptions {
  /** K for precision@k (default 3). */
  k?: number;
}

/** Run one labeled case against the pool under `weights`. */
function runCase(
  c: LabeledCase,
  pool: EvalCandidate[],
  weights: MatchWeights,
  k: number
): CaseResult {
  const { quiz } = c;
  // Restriction model: translate the legacy cuisineBlocklist onto the four axes
  // (allergies are no longer a filter). Explicit fields override the derivation.
  const split = splitUserRestrictions(quiz.cuisineBlocklist ?? []);
  const ctx: FilterContext = {
    homeLat: quiz.homeLat,
    homeLng: quiz.homeLng,
    maxDistanceKm: quiz.maxDistanceKm,
    budgetTier: quiz.budgetTier,
    accessibilityNeeds: quiz.accessibilityNeeds,
    groupSize: quiz.groupSize,
    travelMode: quiz.travelMode ?? "car",
    forecast: quiz.forecast,
    avoidedExposures: quiz.avoidedExposures ?? split.avoidedExposures,
    dietaryRequirements: quiz.dietaryRequirements ?? split.dietaryRequirements,
    userAge: quiz.userAge ?? null,
  };

  const scored: Array<ScoredCandidate & { key: string }> = [];
  for (const cand of pool) {
    const verdict = filterCandidate(
      {
        entityId: 0,
        slotType: cand.slotType,
        lat: cand.lat,
        lng: cand.lng,
        priceTier: cand.priceTier,
        capacityMin: cand.capacityMin,
        capacityMax: cand.capacityMax,
        weatherSensitive: cand.weatherSensitive,
        indoorOutdoor: cand.indoorOutdoor,
        accessibilityFlags: cand.accessibilityFlags,
        foodTypes: cand.foodTypes,
        dietaryOptions: cand.dietaryOptions ?? cand.foodTypes,
        exposureTags: cand.exposureTags,
        minAge: cand.minAge,
      },
      ctx
    );
    if (!verdict.pass) continue;

    const distanceKm = haversineKm(
      { lat: quiz.homeLat, lng: quiz.homeLng },
      { lat: cand.lat, lng: cand.lng }
    );
    const { total } = scoreMatch(
      {
        userCategoryVector: quiz.categoryVector,
        entityCategoryVector: cand.categoryVector,
        userAxes: quiz.axes,
        entityAxes: cand.axisScores,
        distanceKm,
        maxDistanceKm: quiz.maxDistanceKm ?? 50,
        categoryWeight: cand.categoryWeight ?? null,
        partnerCreatedAt: cand.partnerCreatedAt,
        occasion: quiz.occasion,
        entityThemeTags: cand.themeTags,
        rating: cand.rating
      },
      weights
    );
    scored.push({ entityId: 0, slotType: cand.slotType, score: total, key: cand.key });
  }

  const ranked = rankCandidates(scored) as Array<ScoredCandidate & { key: string; rank: number }>;
  const topKey = ranked[0]?.key ?? null;
  const idealHit = ranked.find((r) => c.idealKeys.includes(r.key));
  const rankOfIdeal = idealHit ? idealHit.rank : null;

  return {
    id: c.id,
    topKey,
    idealKeys: c.idealKeys,
    rankOfIdeal,
    eligibleCount: scored.length,
    hitAt1: topKey !== null && c.idealKeys.includes(topKey),
    hitAtK: rankOfIdeal !== null && rankOfIdeal <= k
  };
}

/**
 * Evaluate `cases` against `pool` under `weights` (defaults to the shipped
 * §6.2 weights) and return precision/coverage metrics.
 */
export function evaluate(
  cases: LabeledCase[],
  pool: EvalCandidate[],
  weights: MatchWeights = DEFAULT_MATCH_WEIGHTS,
  opts: EvalOptions = {}
): EvalReport {
  const k = opts.k ?? 3;
  const perCase = cases.map((c) => runCase(c, pool, weights, k));
  const n = perCase.length || 1;
  return {
    cases: perCase.length,
    k,
    precisionAt1: perCase.filter((r) => r.hitAt1).length / n,
    precisionAtK: perCase.filter((r) => r.hitAtK).length / n,
    coverage: perCase.filter((r) => r.eligibleCount > 0).length / n,
    perCase
  };
}

/** Render an `EvalReport` as a human-readable block (for the CLI runner). */
export function formatReport(label: string, report: EvalReport): string {
  const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
  const lines = [
    `── ${label} ──`,
    `cases=${report.cases}  k=${report.k}`,
    `precision@1=${pct(report.precisionAt1)}  precision@${report.k}=${pct(report.precisionAtK)}  coverage=${pct(report.coverage)}`,
    ...report.perCase.map(
      (r) =>
        `  ${r.hitAt1 ? "✓" : r.hitAtK ? "~" : "✗"} ${r.id}: top=${r.topKey ?? "—"} ` +
        `ideal=[${r.idealKeys.join(",")}] rank=${r.rankOfIdeal ?? "—"} eligible=${r.eligibleCount}`
    )
  ];
  return lines.join("\n");
}
