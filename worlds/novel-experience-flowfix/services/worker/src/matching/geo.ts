/** Geo helpers — pure functions, no side effects (PRD §6.1). */

const EARTH_KM = 6371;

/**
 * Haversine great-circle distance in kilometres between two lat/lng points.
 */
export function haversineKm(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number }
): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  return 2 * EARTH_KM * Math.asin(Math.sqrt(h));
}

/**
 * Rough travel-time estimate in minutes.
 * Speeds: car ~40 km/h urban, public ~20 km/h, walk ~5 km/h, bike ~15 km/h.
 */
export function travelMinutes(
  km: number,
  mode: "car" | "public" | "walk" | "bike"
): number {
  const speeds = { car: 40, public: 20, walk: 5, bike: 15 } as const;
  return (km / speeds[mode]) * 60;
}
