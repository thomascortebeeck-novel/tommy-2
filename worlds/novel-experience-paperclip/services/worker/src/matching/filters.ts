/**
 * Candidate filtering — PRD §6.1 + restriction model (2026-07-24).
 * Pure functions, no I/O.
 *
 * Hard gates, in order: geo/travel, budget, accessibility (venue must PROVIDE
 * the flag), exposure (activity must NOT contain an avoided hazard), dietary
 * (restaurant must ACCOMMODATE every required diet), age eligibility, group
 * size, weather. Allergies are NOT filtered here — they are a soft score
 * preference (see score.ts / ALLERGY_ACCOMMODATION_BONUS).
 */
import { MAX_TRAVEL_MIN } from "@novel/shared";
import { haversineKm, travelMinutes } from "./geo.js";
import type { ForecastResult } from "./weather.js";

export interface EntityCandidate {
  entityId: number;
  slotType: "activity" | "restaurant";
  lat: number;
  lng: number;
  priceTier: number;
  capacityMin?: number;
  capacityMax: number;
  weatherSensitive?: boolean;
  /** Venue accessibility_flags — accommodations the venue PROVIDES (Axis 2). */
  accessibilityFlags: string[];
  /** food_type list for restaurants (cuisine — used by category pick / scoring). */
  foodTypes?: string[];
  /** dietary_options the restaurant can accommodate (Axis 3, restaurants). */
  dietaryOptions?: string[];
  /** exposure_tags the activity CONTAINS (Axis 1, activities). */
  exposureTags?: string[];
  /** Minimum age the experience requires (eligibility); null/undefined = none. */
  minAge?: number | null;
  /** indoorOutdoor for activities */
  indoorOutdoor?: "indoor" | "outdoor";
  /** entity's created_at date for freshness */
  partnerCreatedAt?: Date;
}

export interface FilterContext {
  homeLat: number;
  homeLng: number;
  maxDistanceKm?: number;
  budgetTier: number;
  /** Venue accessibility_flags the user NEEDS — venue must provide all (Axis 2). */
  accessibilityNeeds: string[];
  groupSize: number;
  travelMode?: "car" | "public" | "walk";
  forecast?: ForecastResult;
  /** exposure_tags the user avoids — an activity carrying any is excluded (Axis 1). */
  avoidedExposures?: string[];
  /** dietary_options the user requires — a restaurant must carry all (Axis 3). */
  dietaryRequirements?: string[];
  /** User's age in years (from users.dob); null/undefined = unknown → age gate skipped. */
  userAge?: number | null;
}

export type FilterResult =
  | { pass: true }
  | { pass: false; reason: string };

/**
 * Returns `{ pass: true }` if the candidate should be included, else `{ pass: false, reason }`.
 */
export function filterCandidate(
  candidate: EntityCandidate,
  ctx: FilterContext
): FilterResult {
  const km = haversineKm(
    { lat: ctx.homeLat, lng: ctx.homeLng },
    { lat: candidate.lat, lng: candidate.lng }
  );

  // Geo / travel-time filter
  if (ctx.maxDistanceKm !== undefined && km > ctx.maxDistanceKm) {
    return { pass: false, reason: `distance ${km.toFixed(1)} km > max ${ctx.maxDistanceKm} km` };
  }
  const mode = ctx.travelMode ?? "car";
  const mins = travelMinutes(km, mode);
  if (mins > MAX_TRAVEL_MIN) {
    return { pass: false, reason: `travel ${mins.toFixed(0)} min > max ${MAX_TRAVEL_MIN} min` };
  }

  // Budget tier — accept same tier or one above/below (within ±1)
  if (Math.abs(candidate.priceTier - ctx.budgetTier) > 1) {
    return {
      pass: false,
      reason: `price tier ${candidate.priceTier} incompatible with budget ${ctx.budgetTier}`,
    };
  }

  // Accessibility (Axis 2) — the venue must PROVIDE every flag the user needs.
  for (const need of ctx.accessibilityNeeds) {
    if (!candidate.accessibilityFlags.includes(need)) {
      return { pass: false, reason: `missing accessibility flag: ${need}` };
    }
  }

  // Exposure (Axis 1) — an activity that CONTAINS a hazard the user avoids is
  // excluded (e.g. fear of heights → no aerial/climbing). Restaurants have no
  // exposure axis. An untagged activity carries no known exposure → not excluded.
  if (candidate.slotType === "activity" && ctx.avoidedExposures && candidate.exposureTags) {
    for (const exposure of ctx.avoidedExposures) {
      if (candidate.exposureTags.includes(exposure)) {
        return { pass: false, reason: `exposure ${exposure} avoided` };
      }
    }
  }

  // Dietary (Axis 3) — a restaurant must be able to ACCOMMODATE every diet the
  // user requires (all diets are hard, per operator 2026-07-24). Direction is
  // "venue offers X" (require), never "food_type is X" (the old inverted bug).
  if (candidate.slotType === "restaurant" && ctx.dietaryRequirements) {
    const offered = candidate.dietaryOptions ?? [];
    for (const required of ctx.dietaryRequirements) {
      if (!offered.includes(required)) {
        return { pass: false, reason: `missing dietary option: ${required}` };
      }
    }
  }

  // Eligibility — hard age gate, but only when we actually know the user's age
  // AND the venue declares a minimum. Unknown age never excludes.
  if (
    ctx.userAge != null &&
    candidate.minAge != null &&
    ctx.userAge < candidate.minAge
  ) {
    return { pass: false, reason: `min age ${candidate.minAge} > user age ${ctx.userAge}` };
  }

  // Group size
  const minCap = candidate.capacityMin ?? 1;
  if (ctx.groupSize < minCap || ctx.groupSize > candidate.capacityMax) {
    return {
      pass: false,
      reason: `group size ${ctx.groupSize} outside capacity [${minCap},${candidate.capacityMax}]`,
    };
  }

  // Weather — outdoor & weather_sensitive activities excluded when forecast is poor
  if (
    candidate.weatherSensitive &&
    candidate.indoorOutdoor === "outdoor" &&
    ctx.forecast?.poor
  ) {
    return { pass: false, reason: "weather_sensitive outdoor with poor forecast" };
  }

  return { pass: true };
}
