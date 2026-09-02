/**
 * Surprise-safe match rationale tags (NOVA-270).
 *
 * Derives short, user-facing rationale chips from the score breakdown and
 * booking context — without revealing the venue. Each tag maps to a brand-voiced
 * i18n key in the web app (`bookingStatus.rationaleChips.<tag>`).
 *
 * Tags sit OUTSIDE the locked §6.2 SCORE_WEIGHTS so Gate G2 is untouched.
 * Pure function: deterministic, no side-effects, testable in isolation.
 */
import type { MatchScoreBreakdown } from "./match-score.js";

export const RATIONALE_TAGS = [
  "close-by",
  "fits-your-vibe",
  "weather-smart",
  "dietary-matched",
  "popular-pick",
  "new-arrival",
  "accessibility-matched",
] as const;

export type RationaleTag = (typeof RATIONALE_TAGS)[number];

export interface RationaleInput {
  score: MatchScoreBreakdown;
  /** Dietary restrictions + cuisine blocklist from the user's taste profile.
   *  Non-empty → the venue already passed those hard gates → show the tag. */
  dietaryRestrictions: string[];
  /** Whether a weather forecast was fetched for this booking's date/location. */
  forecastChecked: boolean;
  /** Whether the forecast is poor (rain / wind over threshold). Defaults false. */
  forecastPoor?: boolean;
  /** Venue flags that would accommodate the user's PROFILE fears/physical
   *  restrictions (spec G3, mapped via RESTRICTION_TO_VENUE_FLAG). SOFT signal
   *  only — the hard gate keys on booking-form accessibilityNeeds, because the
   *  catalog is not broadly tagged yet. Defaults []. */
  profileNeedFlags?: string[];
  /** The candidate venue's accessibility_flags. Defaults []. */
  candidateAccessibilityFlags?: string[];
}

/**
 * Derive a set of non-spoiling rationale tags for a matched candidate.
 *
 * Thresholds are intentionally relaxed: the goal is reassurance, not a
 * forensic breakdown. Tags are additive — a result with zero tags is valid
 * (e.g. a new venue with no ratings, no weather data, and neutral alignment).
 */
export function deriveRationaleTags(input: RationaleInput): RationaleTag[] {
  const tags: RationaleTag[] = [];
  const { score, dietaryRestrictions, forecastChecked, forecastPoor = false } = input;

  // close-by: venue sits well within the user's distance budget
  if (score.distanceFactor >= 0.75) {
    tags.push("close-by");
  }

  // fits-your-vibe: strong taste/axis alignment, the occasion bonus fired, or
  // the user's per-slot category pick matched (chosenCategory → categoryStrength;
  // the no-pick floor is 0.1, so require a real match well above it)
  if (
    score.axisAlignmentVal >= 0.70 ||
    score.tasteCosine >= 0.55 ||
    score.occasionBonusVal > 0 ||
    score.categoryStrength >= 0.5
  ) {
    tags.push("fits-your-vibe");
  }

  // weather-smart: we checked the forecast and it looks good for the evening
  // (shown only when forecast data was actually fetched — not when it timed out)
  if (forecastChecked && !forecastPoor) {
    tags.push("weather-smart");
  }

  // dietary-matched: user has restrictions, and this venue cleared all dietary gates
  if (dietaryRestrictions.length > 0) {
    tags.push("dietary-matched");
  }

  // popular-pick: above-average venue rating nudged this match upward
  if (score.ratingBonusVal > 0) {
    tags.push("popular-pick");
  }

  // new-arrival: freshness bonus applied — venue joined the platform recently
  if (score.freshnessBonus > 0) {
    tags.push("new-arrival");
  }

  // accessibility-matched (spec G3): the user has profile fears/physical needs
  // and this venue is tagged as accommodating ALL of them. Untagged venues
  // simply earn no tag — never an exclusion (soft by design until the catalog
  // is broadly tagged).
  const { profileNeedFlags = [], candidateAccessibilityFlags = [] } = input;
  if (
    profileNeedFlags.length > 0 &&
    profileNeedFlags.every((f) => candidateAccessibilityFlags.includes(f))
  ) {
    tags.push("accessibility-matched");
  }

  return tags;
}
