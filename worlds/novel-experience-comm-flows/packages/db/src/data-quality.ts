/**
 * NOVA-18: Data-quality validator for Antwerp venue fixtures.
 * Checks: missing address/hours/descriptions/price_band, broken coordinates.
 * Used by the seed script to surface issues after ingestion.
 */

import type { ActivityFixture, RestaurantFixture } from "./fixtures/antwerp.js";

/** Antwerp bounding box (generous): lat 50.9–51.5, lng 4.0–4.8 */
const LAT_MIN = 50.9, LAT_MAX = 51.5;
const LNG_MIN = 4.0,  LNG_MAX = 4.8;

export interface QualityIssue {
  entity: "activity" | "restaurant";
  key: string;
  name: string;
  severity: "critical" | "warning";
  field: string;
  detail: string;
}

function inAntwerp(lat: number, lng: number): boolean {
  return lat >= LAT_MIN && lat <= LAT_MAX && lng >= LNG_MIN && lng <= LNG_MAX;
}

function pushIf(issues: QualityIssue[], cond: boolean, issue: QualityIssue): void {
  if (cond) issues.push(issue);
}

export function validateFixtures(
  activities: ActivityFixture[],
  restaurants: RestaurantFixture[]
): QualityIssue[] {
  const issues: QualityIssue[] = [];

  for (const a of activities) {
    const base = { entity: "activity" as const, key: a.key, name: a.name };
    pushIf(issues, !a.address?.trim(),        { ...base, severity: "critical", field: "address",        detail: "missing address" });
    pushIf(issues, Object.keys(a.openingHours ?? {}).length === 0, { ...base, severity: "critical", field: "opening_hours", detail: "no opening hours defined" });
    pushIf(issues, !a.descriptionNl?.trim(),  { ...base, severity: "critical", field: "description_nl", detail: "missing Dutch description" });
    pushIf(issues, !a.descriptionEn?.trim(),  { ...base, severity: "critical", field: "description_en", detail: "missing English description" });
    pushIf(issues, !a.priceBand?.trim(),      { ...base, severity: "critical", field: "price_band",     detail: "missing price band" });
    pushIf(issues, !inAntwerp(a.lat, a.lng),  { ...base, severity: "critical", field: "coordinates",   detail: `(${a.lat}, ${a.lng}) outside Antwerp bounding box` });
    pushIf(issues, a.indoorOutdoor === "outdoor" && !a.weatherSensitive,
      { ...base, severity: "warning", field: "weather_sensitive", detail: "outdoor activity with weatherSensitive=false — confirm intentional" });
  }

  for (const r of restaurants) {
    const base = { entity: "restaurant" as const, key: r.key, name: r.name };
    pushIf(issues, !r.address?.trim(),        { ...base, severity: "critical", field: "address",        detail: "missing address" });
    pushIf(issues, Object.keys(r.openingHours ?? {}).length === 0, { ...base, severity: "critical", field: "opening_hours", detail: "no opening hours defined" });
    pushIf(issues, !r.descriptionNl?.trim(),  { ...base, severity: "critical", field: "description_nl", detail: "missing Dutch description" });
    pushIf(issues, !r.descriptionEn?.trim(),  { ...base, severity: "critical", field: "description_en", detail: "missing English description" });
    pushIf(issues, !r.priceBand?.trim(),      { ...base, severity: "critical", field: "price_band",     detail: "missing price band" });
    pushIf(issues, !inAntwerp(r.lat, r.lng),  { ...base, severity: "critical", field: "coordinates",   detail: `(${r.lat}, ${r.lng}) outside Antwerp bounding box` });
  }

  return issues;
}
