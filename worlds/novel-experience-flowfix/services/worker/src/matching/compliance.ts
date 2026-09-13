/**
 * Post-booking restriction compliance (Wave 2, review A5/A6).
 *
 * Re-checks whether an ALREADY-MATCHED venue still satisfies a booking owner's
 * HARD restriction gates after the fact — used when a partner edits a venue's
 * attributes or a user edits their profile restrictions. Mirrors the restriction
 * gates in `matching/filters.ts` (accessibility / exposure / dietary / min_age)
 * with two deliberate differences:
 *   1. It reports ALL failing reasons, not just the first (ops wants the full picture).
 *   2. It ignores geo / budget / capacity / weather — those are not restriction
 *      compliance and cannot change via a venue/profile edit, so flagging them
 *      here would be noise.
 * Allergy is intentionally absent: it is a SOFT score preference (never excludes),
 * so it can never make a booking non-compliant.
 */
import type { SplitRestrictions } from "@novel/shared";

export interface ComplianceEntity {
  slotType: "activity" | "restaurant";
  /** Venue accessibility_flags (accommodations the venue provides). */
  accessibilityFlags: string[];
  /** exposure_tags the activity contains (activities only). */
  exposureTags?: string[];
  /** dietary_options the restaurant can accommodate (restaurants only). */
  dietaryOptions?: string[];
  /** Minimum age the experience requires; null = none. */
  minAge?: number | null;
}

/**
 * Returns the HARD-gate reasons this entity now FAILS for the given restrictions.
 * An empty array means the booking is still compliant.
 */
export function checkEntityCompliance(
  entity: ComplianceEntity,
  restrictions: SplitRestrictions,
  userAge: number | null
): string[] {
  const reasons: string[] = [];

  // Accessibility (both types): the venue must provide every needed flag.
  for (const need of restrictions.accessibilityNeeds) {
    if (!entity.accessibilityFlags.includes(need)) {
      reasons.push(`missing accessibility flag: ${need}`);
    }
  }

  // Exposure (activities): must not contain a hazard the user avoids.
  if (entity.slotType === "activity") {
    const tags = entity.exposureTags ?? [];
    for (const exposure of restrictions.avoidedExposures) {
      if (tags.includes(exposure)) {
        reasons.push(`exposure ${exposure} avoided`);
      }
    }
  }

  // Dietary (restaurants): must accommodate every required diet.
  if (entity.slotType === "restaurant") {
    const offered = entity.dietaryOptions ?? [];
    for (const required of restrictions.dietaryRequirements) {
      if (!offered.includes(required)) {
        reasons.push(`missing dietary option: ${required}`);
      }
    }
  }

  // Age eligibility (only when the user's age is known).
  if (userAge != null && entity.minAge != null && userAge < entity.minAge) {
    reasons.push(`min age ${entity.minAge} > user age ${userAge}`);
  }

  return reasons;
}
