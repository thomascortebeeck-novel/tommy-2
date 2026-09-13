/**
 * Scoring engine — PRD §6.2.
 * score = 0.40*tasteCosine + 0.30*axisAlignment + 0.15*distanceFactor
 *       + 0.15*categoryStrength + 0.05*freshnessBonus
 * Weights default to the locked SCORE_WEIGHTS (Gate G2). Callers MAY pass an
 * alternate weight set — the offline eval harness (NOVA-19) does this to measure
 * precision/coverage under tuned weights — but production always uses §6.2.
 *
 * NOVA-253: two additive adjustments live outside §6.2 so Gate G2 is untouched:
 *   - weatherPenaltyVal: negative when outdoor + poor forecast
 *   - diversityPenaltyVal: negative per repeated category/cuisine in chain
 */
import {
  SCORE_WEIGHTS,
  FRESHNESS_DAYS,
  WEATHER_OUTDOOR_PENALTY,
  DIVERSITY_REPEAT_PENALTY,
} from "@novel/shared";

/** The five §6.2 core weights the scoring engine reads. */
export interface ScoreWeights {
  tasteCosine: number;
  axisAlignment: number;
  distanceFactor: number;
  categoryStrength: number;
  freshnessBonus: number;
}

/** Cosine similarity of two sparse vectors (record<string, number>). 0 if either empty. */
export function cosine(
  a: Record<string, number>,
  b: Record<string, number>
): number {
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length === 0 || keysB.length === 0) return 0;

  let dot = 0;
  let magA = 0;
  let magB = 0;

  for (const k of keysA) {
    const va = a[k] ?? 0;
    const vb = b[k] ?? 0;
    dot += va * vb;
    magA += va * va;
  }
  for (const k of keysB) {
    const vb = b[k] ?? 0;
    magB += vb * vb;
  }

  if (magA === 0 || magB === 0) return 0;
  return dot / (Math.sqrt(magA) * Math.sqrt(magB));
}

/** Mean axis alignment over 5 axes, each in [-1,1]. */
export function axisAlignment(
  userAxes: Record<string, number>,
  entityAxes: Record<string, number>
): number {
  const axes = [
    "active_calm",
    "handson_spectator",
    "novelty_comfort",
    "heady_sensory",
    "lively_intimate",
  ];
  const scores = axes.map((ax) => {
    const u = userAxes[ax] ?? 0;
    const e = entityAxes[ax] ?? 0;
    return 1 - Math.abs(u - e) / 2;
  });
  return scores.reduce((s, v) => s + v, 0) / axes.length;
}

/** Clamp a number to [min, max]. */
function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export interface ScoreInput {
  /** User's category vector from taste profile. */
  userCategoryVector: Record<string, number>;
  /** Entity's category vector. */
  entityCategoryVector: Record<string, number>;
  /** User's 5-axis taste profile. */
  userAxes: Record<string, number>;
  /** Entity's axis scores. */
  entityAxes: Record<string, number>;
  /** Distance from user home to entity in km. */
  distanceKm: number;
  /** User's max_distance_km (or a high default if not set). */
  maxDistanceKm: number;
  /** Weight of the chosen category from activity_has_category. null/undefined → 0.1. */
  categoryWeight?: number | null;
  /** Partner's created_at timestamp (for freshness). */
  partnerCreatedAt: Date;

  // ── NOVA-253: weather-aware + diversity fields (all optional) ──────────────

  /** True when the venue is outdoor (indoorOutdoor === "outdoor"). */
  isOutdoor?: boolean;
  /** True when the Fri/Sat evening forecast is poor (from ForecastResult.poor).
   *  Caller fetches the forecast asynchronously; scorer receives the boolean so
   *  this function stays synchronous and deterministic. */
  forecastPoor?: boolean;
  /** Category keys already committed in this booking chain (e.g. the activity's
   *  category vector keys when scoring a restaurant slot). */
  chainCategories?: string[];
  /** Cuisine types already committed in this booking chain (e.g. the activity's
   *  foodTypes when applicable, or a prior restaurant's cuisine). */
  chainCuisines?: string[];
  /** This candidate's cuisine type labels (e.g. foodTypes for a restaurant).
   *  Used by the diversity penalty alongside entityCategoryVector keys. */
  entityCuisineTypes?: string[];
}

export interface ScoreOutput {
  score: number;
  tasteCosine: number;
  axisAlignmentVal: number;
  distanceFactor: number;
  categoryStrength: number;
  freshnessBonus: number;
  /** Negative penalty when outdoor + poor forecast (0 otherwise). */
  weatherPenaltyVal: number;
  /** Negative penalty for category/cuisine repeats in the chain (0 if no chain). */
  diversityPenaltyVal: number;
}

/**
 * Weather penalty (NOVA-253): returns `penalty` (negative) when the venue is
 * outdoor AND the forecast is poor; returns 0 otherwise. Indoor venues and
 * clear-forecast evenings are unaffected. Deterministic — caller supplies the
 * pre-fetched `forecastPoor` boolean.
 */
export function outdoorWeatherPenalty(
  isOutdoor: boolean,
  forecastPoor: boolean,
  penalty: number = WEATHER_OUTDOOR_PENALTY
): number {
  return isOutdoor && forecastPoor ? penalty : 0;
}

/**
 * Diversity penalty (NOVA-253): counts how many of the candidate's category
 * keys (from `entityCategoryVector`) appear in `chainCategories`, plus how
 * many of its `entityCuisineTypes` appear in `chainCuisines`. Multiplies the
 * collision count by `penaltyPerRepeat` (negative). Capped at 4× to avoid
 * zeroing out scores entirely.
 *
 * Keeps the Activity→Restaurant pair varied — e.g. an "outdoor" restaurant
 * is penalized after an outdoor activity.
 */
export function diversityPenalty(
  entityCategoryVector: Record<string, number>,
  entityCuisineTypes: string[],
  chainCategories: string[],
  chainCuisines: string[],
  penaltyPerRepeat: number = DIVERSITY_REPEAT_PENALTY
): number {
  if (chainCategories.length === 0 && chainCuisines.length === 0) return 0;

  const chainCatSet = new Set(chainCategories);
  const chainCuisineSet = new Set(chainCuisines);

  let collisions = 0;
  for (const cat of Object.keys(entityCategoryVector)) {
    if (chainCatSet.has(cat)) collisions++;
  }
  for (const cuisine of entityCuisineTypes) {
    if (chainCuisineSet.has(cuisine)) collisions++;
  }

  if (collisions === 0) return 0;
  const MAX_COLLISIONS = 4;
  return Math.min(collisions, MAX_COLLISIONS) * penaltyPerRepeat;
}

export function scoreCandidate(
  input: ScoreInput,
  weights: ScoreWeights = SCORE_WEIGHTS
): ScoreOutput {
  const tasteCosine = cosine(input.userCategoryVector, input.entityCategoryVector);

  const axisAlignmentVal = axisAlignment(input.userAxes, input.entityAxes);

  const distanceFactor = clamp(1 - input.distanceKm / input.maxDistanceKm, 0, 1);

  const categoryStrength = input.categoryWeight ?? 0.1;

  const ageMs = Date.now() - input.partnerCreatedAt.getTime();
  const ageDays = ageMs / (1000 * 60 * 60 * 24);
  const freshnessBonus = ageDays < FRESHNESS_DAYS ? weights.freshnessBonus : 0;

  const weatherPenaltyVal = outdoorWeatherPenalty(
    input.isOutdoor ?? false,
    input.forecastPoor ?? false
  );

  const diversityPenaltyVal = diversityPenalty(
    input.entityCategoryVector,
    input.entityCuisineTypes ?? [],
    input.chainCategories ?? [],
    input.chainCuisines ?? []
  );

  const score =
    weights.tasteCosine * tasteCosine +
    weights.axisAlignment * axisAlignmentVal +
    weights.distanceFactor * distanceFactor +
    weights.categoryStrength * categoryStrength +
    freshnessBonus +
    weatherPenaltyVal +
    diversityPenaltyVal;

  return {
    score,
    tasteCosine,
    axisAlignmentVal,
    distanceFactor,
    categoryStrength,
    freshnessBonus,
    weatherPenaltyVal,
    diversityPenaltyVal,
  };
}
