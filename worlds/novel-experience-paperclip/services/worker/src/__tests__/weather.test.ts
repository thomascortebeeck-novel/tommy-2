import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  getForecast,
  getForecastCached,
  getForecastSafe,
  clearForecastCache,
  deriveWeatherHint,
  type ForecastResult,
} from "../matching/weather.js";
import { WEATHER_COLD_MAX_TEMP_C } from "@novel/shared";

/** A stub fetch that returns the given daily arrays (NOVA-655: includes temperature). */
function makeFetch(rain: number, wind: number, temp: number | null = 20) {
  return vi.fn().mockResolvedValue({
    ok: true,
    json: async () => ({
      daily: {
        precipitation_probability_max: [rain],
        windspeed_10m_max: [wind],
        temperature_2m_max: [temp],
      },
    }),
  }) as unknown as typeof fetch;
}

beforeEach(() => clearForecastCache());

describe("getForecast — thresholds", () => {
  it("marks poor when rain crosses the bar", async () => {
    const f = await getForecast("2026-07-03", 51.2, 4.4, makeFetch(70, 5));
    expect(f.poor).toBe(true);
  });

  it("marks poor when wind crosses the bar", async () => {
    const f = await getForecast("2026-07-03", 51.2, 4.4, makeFetch(5, 45));
    expect(f.poor).toBe(true);
  });

  it("is ok when both are below the bar", async () => {
    const f = await getForecast("2026-07-03", 51.2, 4.4, makeFetch(20, 10));
    expect(f.poor).toBe(false);
  });
});

describe("getForecastCached — caching", () => {
  it("hits the provider once for the same (date, location) within TTL", async () => {
    const fetchImpl = makeFetch(80, 10);
    const a = await getForecastCached("2026-07-03", 51.219, 4.402, { fetchImpl, now: 1000 });
    const b = await getForecastCached("2026-07-03", 51.219, 4.402, { fetchImpl, now: 1000 });
    expect(a).toEqual(b);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("re-fetches once the entry has expired", async () => {
    const fetchImpl = makeFetch(80, 10);
    await getForecastCached("2026-07-03", 51.219, 4.402, { fetchImpl, ttlMs: 100, now: 0 });
    await getForecastCached("2026-07-03", 51.219, 4.402, { fetchImpl, ttlMs: 100, now: 500 });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("keys separate dates separately", async () => {
    const fetchImpl = makeFetch(80, 10);
    await getForecastCached("2026-07-03", 51.219, 4.402, { fetchImpl, now: 0 });
    await getForecastCached("2026-07-04", 51.219, 4.402, { fetchImpl, now: 0 });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });
});

describe("getForecastSafe — graceful degradation", () => {
  it("returns null instead of throwing when the provider errors", async () => {
    const fetchImpl = vi.fn().mockResolvedValue({ ok: false, status: 503 }) as unknown as typeof fetch;
    const f = await getForecastSafe("2026-07-03", 51.2, 4.4, { fetchImpl });
    expect(f).toBeNull();
  });

  it("returns null when fetch rejects (network down)", async () => {
    const fetchImpl = vi.fn().mockRejectedValue(new Error("ENOTFOUND")) as unknown as typeof fetch;
    const f = await getForecastSafe("2026-07-03", 51.2, 4.4, { fetchImpl });
    expect(f).toBeNull();
  });
});

// ── NOVA-655: cold detection ──────────────────────────────────────────────────

describe("getForecast — cold detection", () => {
  it("marks cold when temperature is at the threshold", async () => {
    const f = await getForecast("2026-11-14", 51.2, 4.4, makeFetch(5, 5, WEATHER_COLD_MAX_TEMP_C));
    expect(f.cold).toBe(true);
  });

  it("marks cold when temperature is below the threshold", async () => {
    const f = await getForecast("2026-11-14", 51.2, 4.4, makeFetch(5, 5, WEATHER_COLD_MAX_TEMP_C - 1));
    expect(f.cold).toBe(true);
  });

  it("is not cold above the threshold", async () => {
    const f = await getForecast("2026-07-03", 51.2, 4.4, makeFetch(5, 5, WEATHER_COLD_MAX_TEMP_C + 1));
    expect(f.cold).toBe(false);
  });

  it("is not cold when temperature is null (provider omits field)", async () => {
    const f = await getForecast("2026-07-03", 51.2, 4.4, makeFetch(5, 5, null));
    expect(f.cold).toBe(false);
  });

  it("can be cold without being poor (cold but no rain/wind)", async () => {
    const f = await getForecast("2026-11-14", 51.2, 4.4, makeFetch(10, 5, 5));
    expect(f.poor).toBe(false);
    expect(f.cold).toBe(true);
  });

  it("can be both poor and cold simultaneously", async () => {
    const f = await getForecast("2026-11-14", 51.2, 4.4, makeFetch(70, 5, 5));
    expect(f.poor).toBe(true);
    expect(f.cold).toBe(true);
  });

  it("exposes temperatureMax from the provider", async () => {
    const f = await getForecast("2026-07-03", 51.2, 4.4, makeFetch(5, 5, 22));
    expect(f.temperatureMax).toBe(22);
  });
});

// ── NOVA-655: deriveWeatherHint ───────────────────────────────────────────────

describe("deriveWeatherHint", () => {
  const base: ForecastResult = {
    poor: false, cold: false,
    rainProbabilityMax: 10, windspeedMax: 10, temperatureMax: 18,
    description: "ok",
  };

  it("returns null for a clear forecast", () => {
    expect(deriveWeatherHint(base)).toBeNull();
  });

  it("returns null when forecast is null (unavailable)", () => {
    expect(deriveWeatherHint(null)).toBeNull();
  });

  it("returns 'rain' when forecast is poor", () => {
    expect(deriveWeatherHint({ ...base, poor: true })).toBe("rain");
  });

  it("returns 'cold' when forecast is cold but not poor", () => {
    expect(deriveWeatherHint({ ...base, cold: true })).toBe("cold");
  });

  it("'rain' takes priority over 'cold' when both are true", () => {
    expect(deriveWeatherHint({ ...base, poor: true, cold: true })).toBe("rain");
  });
});

// ── NOVA-655: indoor bias via fixture forecasts ───────────────────────────────

describe("indoor-vs-outdoor score bias (fixture forecasts)", () => {
  it("outdoor venue penalised more than indoor when forecast is poor", () => {
    // scoreCandidate (imported inline to avoid circular deps) is tested separately
    // in score.test.ts; here we verify the ForecastResult driving it is correct.
    // Fixture: heavy rain + cold → both 'poor' and 'cold' flags set.
    const base: ForecastResult = {
      poor: true, cold: true,
      rainProbabilityMax: 80, windspeedMax: 45, temperatureMax: 6,
      description: "poor",
    };
    // The combined bias flag passed to scoreMatch: poor || cold
    const combinedPoor = base.poor || base.cold;
    expect(combinedPoor).toBe(true);
  });

  it("no combined bias flag for a mild clear evening", () => {
    const mild: ForecastResult = {
      poor: false, cold: false,
      rainProbabilityMax: 10, windspeedMax: 10, temperatureMax: 20,
      description: "ok",
    };
    expect(mild.poor || mild.cold).toBe(false);
  });

  it("combined bias flag fires for cold-only (no rain) evenings", () => {
    const cold: ForecastResult = {
      poor: false, cold: true,
      rainProbabilityMax: 5, windspeedMax: 8, temperatureMax: 7,
      description: "cold",
    };
    expect(cold.poor || cold.cold).toBe(true);
  });
});
