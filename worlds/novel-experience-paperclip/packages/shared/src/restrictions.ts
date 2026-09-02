/**
 * Restriction & accessibility vocabularies (operator 2026-07-23, spec G3).
 *
 * Single source of truth shared by the profile page (option chips), the admin
 * partner forms (venue accessibility checkboxes), and the worker (soft
 * profile-accessibility rationale signal). Slugs are English snake_case to
 * match the pre-existing stored values (`user_restrictions`,
 * `user_cuisine_blocklist`, venue `accessibility_flags`); Dutch/English display
 * labels live in the web i18n bundles (`profile.restriction_*`, `profile.food_*`,
 * `admin.partners.flag_*`).
 */

/** Fears — stored in user_restrictions. 2026-07-23 additions: animals, needles_blood. */
export const PHOBIA_OPTIONS = [
  "heights",
  "enclosed_spaces",
  "crowds",
  "darkness",
  "water",
  "loud_noise",
  "animals",
  "needles_blood",
] as const;

/** Physical needs — stored in user_restrictions. 2026-07-23 additions:
 *  pregnancy, hearing_impaired, vision_impaired. */
export const PHYSICAL_OPTIONS = [
  "wheelchair",
  "stairs",
  "long_walking",
  "standing_long",
  "low_light",
  "pregnancy",
  "hearing_impaired",
  "vision_impaired",
] as const;

/** Dietary — stored in user_cuisine_blocklist (the worker's cuisine/dietary
 *  filter path). 2026-07-23 additions: fish, egg, soy, sesame allergies +
 *  pescatarian, no_alcohol diets. */
export const FOOD_RESTRICTION_OPTIONS = [
  "gluten",
  "lactose",
  "nuts",
  "shellfish",
  "pork",
  "vegan",
  "vegetarian",
  "halal",
  "kosher",
  "fish",
  "egg",
  "soy",
  "sesame",
  "pescatarian",
  "no_alcohol",
] as const;

/**
 * Venue accessibility_flags vocabulary — ACCOMMODATION direction: a flag on a
 * venue promises the venue accommodates that need (`animals` on a user +
 * `no_animals` on a venue → safe). The worker's HARD gate (filters.ts) keys on
 * booking-form accessibilityNeeds only; PROFILE fears/physical produce a SOFT
 * rationale signal until the catalog is broadly tagged (spec G3.3).
 * First two entries are the pre-existing free-text conventions.
 */
export const VENUE_ACCESSIBILITY_FLAGS = [
  "wheelchair",
  "step_free",
  "no_animals",
  "no_needles_blood",
  "pregnancy_friendly",
  "hearing_impaired_friendly",
  "vision_impaired_friendly",
  "low_light_friendly",
  "seated_available",
] as const;

/** Map a profile fear/physical restriction slug to the venue flag that
 *  accommodates it. Restrictions without a mapping (e.g. quiz-era a11y: rows)
 *  carry no venue signal. */
export const RESTRICTION_TO_VENUE_FLAG: Readonly<Record<string, string>> = {
  wheelchair: "wheelchair",
  stairs: "step_free",
  long_walking: "seated_available",
  standing_long: "seated_available",
  low_light: "low_light_friendly",
  animals: "no_animals",
  needles_blood: "no_needles_blood",
  pregnancy: "pregnancy_friendly",
  hearing_impaired: "hearing_impaired_friendly",
  vision_impaired: "vision_impaired_friendly",
};
