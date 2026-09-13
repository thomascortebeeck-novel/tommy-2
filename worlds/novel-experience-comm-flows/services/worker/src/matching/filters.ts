/**
 * Candidate filtering — PRD §6.1.
 * Pure functions, no I/O.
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
  accessibilityFlags: string[];
  /** food_type list for restaurants */
  foodTypes?: string[];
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
  accessibilityNeeds: string[];
  groupSize: number;
  travelMode?: "car" | "public" | "walk";
  forecast?: ForecastResult;
  cuisineBlocklist?: string[];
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

  // Accessibility
  for (const need of ctx.accessibilityNeeds) {
    if (!candidate.accessibilityFlags.includes(need)) {
      return { pass: false, reason: `missing accessibility flag: ${need}` };
    }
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

  // Cuisine blocklist (restaurants)
  if (candidate.slotType === "restaurant" && candidate.foodTypes && ctx.cuisineBlocklist) {
    for (const ft of candidate.foodTypes) {
      if (ctx.cuisineBlocklist.includes(ft)) {
        return { pass: false, reason: `cuisine ${ft} in blocklist` };
      }
    }
  }

  return { pass: true };
}
