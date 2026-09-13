/** Open-Meteo weather forecast helper (PRD §6.1) + day-of cache (NOVA-655). */

import {
  WEATHER_POOR_RAIN_PCT,
  WEATHER_POOR_WIND_KMH,
  WEATHER_CACHE_TTL_MS,
  WEATHER_COLD_MAX_TEMP_C,
} from "@novel/shared";
import { fetchWithTimeout, WEATHER_TIMEOUT_MS } from "../http.js";

export interface ForecastResult {
  /** True when rain probability ≥ WEATHER_POOR_RAIN_PCT OR windspeed ≥ WEATHER_POOR_WIND_KMH. */
  poor: boolean;
  /** True when the max daily temperature is at or below WEATHER_COLD_MAX_TEMP_C (°C). */
  cold: boolean;
  rainProbabilityMax: number;
  windspeedMax: number;
  /** Max daily temperature in °C, or null when the provider omits it. */
  temperatureMax: number | null;
  description: string;
}

/** Lightweight hint type surfaced to the booking status UI (NOVA-655). */
export type WeatherHint = "rain" | "cold" | null;

/**
 * Derive the most salient weather hint for the user-facing banner.
 * Returns "rain" when poor (rain/wind threshold crossed), "cold" when only
 * cold, and null when the forecast is clear or unavailable.
 */
export function deriveWeatherHint(forecast: ForecastResult | null): WeatherHint {
  if (!forecast) return null;
  if (forecast.poor) return "rain";
  if (forecast.cold) return "cold";
  return null;
}

/**
 * Fetch the weather forecast for a given date and location.
 * Returns `{ poor: true }` when rain probability or windspeed cross the locked
 * §6.1 thresholds (`WEATHER_POOR_RAIN_PCT` / `WEATHER_POOR_WIND_KMH`).
 *
 * `fetchImpl` defaults to global `fetch`; inject a stub in tests so no network
 * calls are made.
 */
export async function getForecast(
  date: string, // YYYY-MM-DD
  lat: number,
  lng: number,
  fetchImpl: typeof fetch = fetch
): Promise<ForecastResult> {
  const url =
    `https://api.open-meteo.com/v1/forecast` +
    `?latitude=${lat}&longitude=${lng}` +
    `&daily=precipitation_probability_max,windspeed_10m_max,temperature_2m_max` +
    `&start_date=${date}&end_date=${date}` +
    `&timezone=Europe%2FBrussels`;

  const resp = await fetchWithTimeout(url, undefined, WEATHER_TIMEOUT_MS, fetchImpl);
  if (!resp.ok) {
    throw new Error(`Open-Meteo error: ${resp.status}`);
  }

  const json = (await resp.json()) as {
    daily?: {
      precipitation_probability_max?: (number | null)[];
      windspeed_10m_max?: (number | null)[];
      temperature_2m_max?: (number | null)[];
    };
  };

  const rainProbabilityMax = json.daily?.precipitation_probability_max?.[0] ?? 0;
  const windspeedMax = json.daily?.windspeed_10m_max?.[0] ?? 0;
  const temperatureMax = json.daily?.temperature_2m_max?.[0] ?? null;

  const poor =
    rainProbabilityMax >= WEATHER_POOR_RAIN_PCT ||
    windspeedMax >= WEATHER_POOR_WIND_KMH;

  const cold = temperatureMax !== null && temperatureMax <= WEATHER_COLD_MAX_TEMP_C;

  return {
    poor,
    cold,
    rainProbabilityMax,
    windspeedMax,
    temperatureMax,
    description: poor
      ? `poor (rain ${rainProbabilityMax}%, wind ${windspeedMax} km/h)`
      : cold
        ? `cold (${temperatureMax}°C, rain ${rainProbabilityMax}%)`
        : `ok (${temperatureMax ?? "?"}°C, rain ${rainProbabilityMax}%)`,
  };
}

// ─── Forecast cache (NOVA-17) ─────────────────────────────────────────────────
// A single Fri/Sat-evening sweep re-checks many bookings that share a date and
// (rounded) location. Caching the provider response keeps that to one call per
// (date, location) and shields the worker from rate limits. The cache is a plain
// module-level Map with a TTL; `now`/`ttlMs` are injectable so the eviction math
// is deterministic in tests.

interface CacheEntry {
  value: ForecastResult;
  expiresAt: number;
}

const forecastCache = new Map<string, CacheEntry>();

function cacheKey(date: string, lat: number, lng: number): string {
  // Round coords so near-identical home/venue points share one forecast.
  return `${date}:${lat.toFixed(2)}:${lng.toFixed(2)}`;
}

export interface ForecastCacheOpts {
  /** Override the global fetch (tests inject a stub). */
  fetchImpl?: typeof fetch;
  /** Cache TTL in ms (defaults to `WEATHER_CACHE_TTL_MS`). */
  ttlMs?: number;
  /** Current epoch ms (defaults to `Date.now()`); injected for deterministic tests. */
  now?: number;
}

/** Clear the module forecast cache. Test-only helper. */
export function clearForecastCache(): void {
  forecastCache.clear();
}

/**
 * Cached `getForecast`. Returns a fresh result and stores it for `ttlMs`; a hit
 * within the window skips the network. Propagates provider errors to the caller
 * (use {@link getForecastSafe} when you want graceful degradation instead).
 */
export async function getForecastCached(
  date: string,
  lat: number,
  lng: number,
  opts: ForecastCacheOpts = {}
): Promise<ForecastResult> {
  const now = opts.now ?? Date.now();
  const ttl = opts.ttlMs ?? WEATHER_CACHE_TTL_MS;
  const key = cacheKey(date, lat, lng);

  const hit = forecastCache.get(key);
  if (hit && hit.expiresAt > now) return hit.value;

  const value = await getForecast(date, lat, lng, opts.fetchImpl ?? fetch);
  forecastCache.set(key, { value, expiresAt: now + ttl });
  return value;
}

/**
 * Like {@link getForecastCached} but degrades gracefully: returns `null` instead
 * of throwing when the provider is unavailable or returns an error, so a sweep
 * can skip the booking rather than abort (NOVA-17). The failure is logged once.
 */
export async function getForecastSafe(
  date: string,
  lat: number,
  lng: number,
  opts: ForecastCacheOpts = {}
): Promise<ForecastResult | null> {
  try {
    return await getForecastCached(date, lat, lng, opts);
  } catch (err) {
    console.warn(`[worker] weather provider unavailable for ${date}:`, err);
    return null;
  }
}
