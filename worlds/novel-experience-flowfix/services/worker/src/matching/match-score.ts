/**
 * Explicit, testable match scorer over quiz signals (NOVA-19).
 *
 * This is the single source of truth for how a quiz profile scores against a
 * candidate experience. It composes:
 *   - the LOCKED §6.2 core engine (`scoreCandidate`) — taste cosine, axis
 *     alignment, distance, category strength, freshness; and
 *   - additive signal bonuses outside §6.2: OCCASION, RATING, ALLERGY.
 *
 * Quiz signals and where each lands (restriction model 2026-07-24):
 *   - occasion   → `occasionBonus`  (additive score nudge via affinity map)
 *   - category   → `categoryWeight` in the §6.2 core (per-slot chosenCategory;
 *                  NULL = "surprise me", no nudge)
 *   - budget     → hard gate in `filters.ts` (price tier ±1)
 *   - dietary    → hard gate in `filters.ts` (restaurant dietary_options require)
 *   - exposure   → hard gate in `filters.ts` (activity exposure_tags exclude)
 *   - allergy    → SOFT `allergyBonus` here (venue-declared accommodations; never
 *                  a hard gate, per operator decision)
 *   - mobility   → hard gate in `filters.ts` (accessibility flags + travel mode)
 *
 * The per-booking themed-vibes nudge (themeBonus) was removed 2026-07-08 with
 * bookings.theme_tags — steering now happens via per-slot chosenCategory and
 * themed_experiences presets.
 *
 * The eligibility gates live in `filterCandidate`; this module ranks the
 * survivors. All weights are config-driven (`MatchWeights`) so they can be tuned
 * without code edits and swept by the offline eval harness.
 */
import {
  OCCASION_THEME_AFFINITY,
  MIN_RATINGS_FOR_BONUS,
  LOW_CONFIDENCE_MATCH_THRESHOLD,
  ALLERGY_ACCOMMODATION_BONUS,
  notifyCritical,
} from "@novel/shared";
import { scoreCandidate, type ScoreInput, type ScoreOutput } from "./score.js";
import {
  DEFAULT_MATCH_WEIGHTS,
  coreWeights,
  type MatchWeights
} from "./match-weights.js";

/** Aggregate post-experience rating for a venue (NOVA-10 feedback loop). */
export interface RatingAggregate {
  avgRating: number;
  reviewCount: number;
}

/**
 * Occasion nudge: full `weight` if the candidate's tags intersect the occasion's
 * affinity themes (`OCCASION_THEME_AFFINITY`), else 0. Neutral when no occasion
 * is set, the occasion is unknown, or the candidate is untagged.
 */
export function occasionBonus(
  occasion: string | null | undefined,
  entityTags: string[] | null | undefined,
  weight: number
): number {
  if (!occasion || !entityTags || entityTags.length === 0) return 0;
  const affinity = OCCASION_THEME_AFFINITY[occasion];
  if (!affinity || affinity.length === 0) return 0;
  return entityTags.some((tag) => affinity.includes(tag)) ? weight : 0;
}

/**
 * Rating nudge: scaled by how far a venue's mean rating sits above the neutral
 * midpoint (3/5). Neutral (0) below the review threshold or at/below midpoint, so
 * it never lowers a score.
 */
export function ratingBonus(
  agg: RatingAggregate | undefined,
  weight: number
): number {
  if (!agg || agg.reviewCount < MIN_RATINGS_FOR_BONUS) return 0;
  const aboveNeutral = (agg.avgRating - 3) / 2; // 3→0, 5→1
  if (aboveNeutral <= 0) return 0;
  return weight * aboveNeutral;
}

/**
 * Allergy nudge (restriction-model 2026-07-24): +bonus per allergen the venue
 * has DECLARED it can safely cater to that the user is allergic to. Allergies
 * are SOFT (operator decision) — they never exclude a venue in `filters.ts`,
 * they only rank allergen-friendly venues higher. Capped at `maxMatches` so a
 * venue can't run away on capability count alone. Additive, outside §6.2.
 * Neutral (0) when the user has no allergies or the venue declares none.
 */
export function allergyBonus(
  userAllergies: string[] | undefined,
  venueAllergyAccommodations: string[] | undefined,
  bonusPerMatch: number = ALLERGY_ACCOMMODATION_BONUS,
  maxMatches = 4
): number {
  if (!userAllergies?.length || !venueAllergyAccommodations?.length) return 0;
  const declared = new Set(venueAllergyAccommodations);
  let matches = 0;
  for (const allergen of userAllergies) {
    if (declared.has(allergen)) matches++;
  }
  return Math.min(matches, maxMatches) * bonusPerMatch;
}

/** Inputs to the composed match scorer: §6.2 core inputs + signal inputs. */
export interface MatchScoreInput extends ScoreInput {
  /** Booking occasion slug (or null/undefined). */
  occasion?: string | null;
  /** The candidate's own theme_tags (drives the occasion affinity nudge). */
  entityThemeTags?: string[] | null;
  /** Aggregate rating for this venue (NOVA-10), if any. */
  rating?: RatingAggregate;
  /** The user's allergy slugs (soft-prefer venues that accommodate them). */
  userAllergies?: string[];
  /** allergy_accommodations the venue has declared it can cater to. */
  venueAllergyAccommodations?: string[];
}

/** Score breakdown: the §6.2 core output plus each additive signal bonus. */
export interface MatchScoreBreakdown extends ScoreOutput {
  occasionBonusVal: number;
  ratingBonusVal: number;
  /** Soft positive nudge for declared allergen accommodations (0 if none). */
  allergyBonusVal: number;
  /** Final score = core score + all signal bonuses. */
  total: number;
}

/**
 * Score a single candidate against a quiz profile under `weights`.
 * Production passes `DEFAULT_MATCH_WEIGHTS` (the §6.2 defaults); the eval harness
 * sweeps alternative weight sets to measure precision/coverage.
 */
export function scoreMatch(
  input: MatchScoreInput,
  weights: MatchWeights = DEFAULT_MATCH_WEIGHTS
): MatchScoreBreakdown {
  const core = scoreCandidate(input, coreWeights(weights));
  const occasionBonusVal = occasionBonus(input.occasion, input.entityThemeTags, weights.occasionBonus);
  const ratingBonusVal = ratingBonus(input.rating, weights.ratingBonus);
  const allergyBonusVal = allergyBonus(input.userAllergies, input.venueAllergyAccommodations);
  const total = core.score + occasionBonusVal + ratingBonusVal + allergyBonusVal;

  if (total < LOW_CONFIDENCE_MATCH_THRESHOLD) {
    void notifyCritical("warning", "low-confidence match", {
      service: "worker",
      score: String(total.toFixed(3)),
      weatherPenalty: String(core.weatherPenaltyVal),
      diversityPenalty: String(core.diversityPenaltyVal),
    });
  }

  return { ...core, occasionBonusVal, ratingBonusVal, allergyBonusVal, total };
}
