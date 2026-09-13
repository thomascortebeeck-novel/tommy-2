/**
 * Config-driven match weights (NOVA-19).
 *
 * The match score is a weighted sum of two layers:
 *   1. the LOCKED §6.2 core engine (taste cosine, axis alignment, distance,
 *      category strength, freshness) — `SCORE_WEIGHTS`, asserted by Gate G2 and
 *      never tuned in production; and
 *   2. additive signal bonuses that sit OUTSIDE §6.2 (theme, occasion, rating) —
 *      these ARE tunable.
 *
 * `loadMatchWeights(env)` lets the tunable layer (and, for the offline eval
 * harness, the core layer too) be overridden via environment variables WITHOUT
 * code edits. Production omits the env vars and gets the locked defaults, so the
 * §6.2 invariant holds; an operator tuning matching, or the eval harness sweeping
 * weights, supplies overrides.
 */
import {
  SCORE_WEIGHTS,
  OCCASION_MATCH_BONUS,
  RATING_MATCH_BONUS
} from "@novel/shared";
import type { ScoreWeights } from "./score.js";

/** Full tunable weight set: §6.2 core + additive signal bonuses. */
export interface MatchWeights extends ScoreWeights {
  /** Bonus when a candidate's theme_tags fit the booking's occasion affinity. */
  occasionBonus: number;
  /** Max bonus for a well-reviewed venue (scaled by rating above neutral). */
  ratingBonus: number;
}

/** Shipped defaults — core from §6.2, bonuses from their locked constants. */
export const DEFAULT_MATCH_WEIGHTS: MatchWeights = {
  tasteCosine: SCORE_WEIGHTS.tasteCosine,
  axisAlignment: SCORE_WEIGHTS.axisAlignment,
  distanceFactor: SCORE_WEIGHTS.distanceFactor,
  categoryStrength: SCORE_WEIGHTS.categoryStrength,
  freshnessBonus: SCORE_WEIGHTS.freshnessBonus,
  occasionBonus: OCCASION_MATCH_BONUS,
  ratingBonus: RATING_MATCH_BONUS
};

/** Env var name per weight key (read by `loadMatchWeights`). */
const ENV_KEYS: Record<keyof MatchWeights, string> = {
  tasteCosine: "MATCH_W_TASTE_COSINE",
  axisAlignment: "MATCH_W_AXIS_ALIGNMENT",
  distanceFactor: "MATCH_W_DISTANCE_FACTOR",
  categoryStrength: "MATCH_W_CATEGORY_STRENGTH",
  freshnessBonus: "MATCH_W_FRESHNESS_BONUS",
  occasionBonus: "MATCH_W_OCCASION_BONUS",
  ratingBonus: "MATCH_W_RATING_BONUS"
};

/** Parse a finite, non-negative float; otherwise undefined (fall back to default). */
function parseWeight(raw: string | undefined): number | undefined {
  if (raw === undefined || raw.trim() === "") return undefined;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : undefined;
}

/**
 * Build a weight set from `DEFAULT_MATCH_WEIGHTS`, applying any `MATCH_W_*`
 * environment overrides. Pure w.r.t. the supplied `env` map (defaults to
 * `process.env`) so it is trivially testable.
 */
export function loadMatchWeights(
  env: Record<string, string | undefined> = process.env
): MatchWeights {
  const out = { ...DEFAULT_MATCH_WEIGHTS };
  for (const key of Object.keys(ENV_KEYS) as Array<keyof MatchWeights>) {
    const override = parseWeight(env[ENV_KEYS[key]]);
    if (override !== undefined) out[key] = override;
  }
  return out;
}

/** Project a `MatchWeights` down to the five §6.2 core weights. */
export function coreWeights(w: MatchWeights): ScoreWeights {
  return {
    tasteCosine: w.tasteCosine,
    axisAlignment: w.axisAlignment,
    distanceFactor: w.distanceFactor,
    categoryStrength: w.categoryStrength,
    freshnessBonus: w.freshnessBonus
  };
}
