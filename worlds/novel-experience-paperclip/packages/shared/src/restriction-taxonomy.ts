/**
 * Restriction taxonomy — the single source of truth for HOW each stored user
 * restriction is enforced during matching (restriction-model 2026-07-24).
 *
 * The old model overloaded one column (`user_cuisine_blocklist` → venue
 * `food_type`) and used a single exclusion for everything, which produced the
 * inverted-vegetarian bug and a dead accessibility gate. This module splits
 * every stored slug (from `user_restrictions` + `user_cuisine_blocklist`) onto
 * FOUR axes, each with its own enforcement and its own venue-side attribute:
 *
 *   1. exposure      — hazard the ACTIVITY contains  → HARD EXCLUDE if avoided
 *   2. accessibility — accommodation the VENUE provides → HARD REQUIRE if needed
 *   3. dietary       — diet the VENUE can accommodate → HARD REQUIRE (all diets)
 *   4. allergy       — allergen the VENUE declares it caters to → SOFT PREFER
 *
 * Vocabulary slugs come from `restrictions.ts`; this module only classifies.
 */
import { RESTRICTION_TO_VENUE_FLAG } from "./restrictions.js";

export type RestrictionAxis = "exposure" | "accessibility" | "dietary" | "allergy";
export type RestrictionEnforcement = "hard_exclude" | "hard_require" | "soft_prefer";

/** Axis 1 — exposures an ACTIVITY contains (`activities.exposure_tags`). A user
 *  who avoids one → the activity is HARD-EXCLUDED. */
export const EXPOSURE_TAGS = [
  "heights",
  "water",
  "enclosed_spaces",
  "animals",
  "loud_noise",
  "darkness",
  "crowds",
  "needles_blood",
] as const;
export type ExposureTag = (typeof EXPOSURE_TAGS)[number];

/** Axis 3 — diets a RESTAURANT can accommodate (`restaurants.dietary_options`).
 *  A user requirement → the restaurant is HARD-REQUIRED to carry the option. */
export const DIETARY_OPTIONS = [
  "vegetarian",
  "vegan",
  "halal",
  "kosher",
  "pescatarian",
  "no_alcohol",
] as const;
export type DietaryOption = (typeof DIETARY_OPTIONS)[number];

/** Axis 4 — allergens a RESTAURANT declares it can safely cater to
 *  (`restaurants.allergy_accommodations`). A user allergy → the venue is
 *  SOFT-PREFERRED (boosted), never excluded, never messaged. */
export const ALLERGY_OPTIONS = [
  "gluten",
  "lactose",
  "nuts",
  "shellfish",
  "fish",
  "egg",
  "soy",
  "sesame",
  "pork",
] as const;
export type AllergyOption = (typeof ALLERGY_OPTIONS)[number];

const EXPOSURE_SET: ReadonlySet<string> = new Set(EXPOSURE_TAGS);
const DIETARY_SET: ReadonlySet<string> = new Set(DIETARY_OPTIONS);
const ALLERGY_SET: ReadonlySet<string> = new Set(ALLERGY_OPTIONS);

export interface RestrictionClass {
  axis: RestrictionAxis;
  enforcement: RestrictionEnforcement;
  /** The venue-side attribute value this restriction keys on (an exposure_tag,
   *  a venue accessibility_flag, a dietary_option, or an allergy slug). */
  venueRequirement: string;
}

/**
 * Classify one stored user slug into its axis, enforcement, and the venue
 * attribute it maps to. Returns `null` for slugs with no venue mapping (e.g.
 * quiz-era `a11y:`-prefixed rows) — those carry no matching signal and are
 * silently dropped rather than mis-enforced.
 *
 * Order matters: exposures/diets/allergies are checked before the
 * accessibility map so a slug that could appear in both (none do today) is
 * classified deterministically.
 */
export function classifyRestriction(slug: string): RestrictionClass | null {
  if (EXPOSURE_SET.has(slug)) {
    return { axis: "exposure", enforcement: "hard_exclude", venueRequirement: slug };
  }
  if (DIETARY_SET.has(slug)) {
    return { axis: "dietary", enforcement: "hard_require", venueRequirement: slug };
  }
  if (ALLERGY_SET.has(slug)) {
    return { axis: "allergy", enforcement: "soft_prefer", venueRequirement: slug };
  }
  const flag = RESTRICTION_TO_VENUE_FLAG[slug];
  if (flag) {
    return { axis: "accessibility", enforcement: "hard_require", venueRequirement: flag };
  }
  return null;
}

export interface SplitRestrictions {
  /** exposure_tags to hard-exclude activities on. */
  avoidedExposures: string[];
  /** venue accessibility_flags to hard-require. */
  accessibilityNeeds: string[];
  /** dietary_options a restaurant must carry (hard-require). */
  dietaryRequirements: string[];
  /** allergen slugs to soft-prefer venues that declared them. */
  allergyPreferences: string[];
}

/**
 * Split a user's raw restriction slugs (pass the union of `user_restrictions`
 * and `user_cuisine_blocklist`) into the four typed lists the matcher consumes.
 * De-duplicates per axis; unknown slugs are dropped.
 */
export function splitUserRestrictions(slugs: readonly string[]): SplitRestrictions {
  const out: SplitRestrictions = {
    avoidedExposures: [],
    accessibilityNeeds: [],
    dietaryRequirements: [],
    allergyPreferences: [],
  };
  const seen: Record<RestrictionAxis, Set<string>> = {
    exposure: new Set(),
    accessibility: new Set(),
    dietary: new Set(),
    allergy: new Set(),
  };
  for (const slug of slugs) {
    const c = classifyRestriction(slug);
    if (!c) continue;
    if (seen[c.axis].has(c.venueRequirement)) continue;
    seen[c.axis].add(c.venueRequirement);
    if (c.axis === "exposure") out.avoidedExposures.push(c.venueRequirement);
    else if (c.axis === "accessibility") out.accessibilityNeeds.push(c.venueRequirement);
    else if (c.axis === "dietary") out.dietaryRequirements.push(c.venueRequirement);
    else out.allergyPreferences.push(c.venueRequirement);
  }
  return out;
}
