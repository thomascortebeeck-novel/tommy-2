/**
 * Weather-aware contingency decision logic (NOVA-17).
 *
 * Pure, side-effect-free helpers so the day-of contingency rules are unit-testable
 * without Postgres, the clock, or the weather provider. The worker's
 * `/tasks/contingency` sweep composes these: it tags each booking's matched
 * activity indoor/outdoor, re-checks the live forecast inside the day-of window,
 * and — when an outdoor match faces poor weather — prefers an indoor alternative
 * from the already-ranked candidates, else records a note for admin review.
 *
 * Nothing here mutates the locked booking state machine or auto-contacts anyone
 * (hard rails §15/§24.2): the sweep only annotates a confirmed booking for the
 * admin, who actions the swap. The "prefer indoor alternative" is surfaced as a
 * recommendation on that note.
 */
import type { ForecastResult } from "./weather.js";

/** The two physical environments an activity can run in. */
export type ExperienceEnv = "indoor" | "outdoor";

/** Minimal shape of a matched/candidate activity needed to assess weather risk. */
export interface ActivityEnvInfo {
  /** Stored `indoor_outdoor`; null/unknown is treated as indoor (no rain risk). */
  indoorOutdoor: ExperienceEnv | null;
  /** Stored `weather_sensitive` flag. */
  weatherSensitive: boolean;
}

/** Normalize a possibly-null `indoor_outdoor` to a concrete env tag. */
export function classifyEnv(indoorOutdoor: string | null): ExperienceEnv {
  return indoorOutdoor === "outdoor" ? "outdoor" : "indoor";
}

export interface ContingencyAssessment {
  /** Tagged environment of the matched activity. */
  env: ExperienceEnv;
  /** True only when an outdoor, weather-sensitive match meets a poor forecast. */
  atRisk: boolean;
  /** True when the forecast itself crosses the poor-weather bar (rain/wind). */
  rainRisk: boolean;
  /** Short machine reason for the note/log. */
  reason: string;
}

/**
 * Decide whether a matched activity needs a weather contingency given the
 * forecast for its evening. An indoor match, or one not flagged
 * `weather_sensitive`, is never at risk even in a storm. A missing forecast
 * (provider unavailable) is treated as "no risk" so the sweep degrades quietly —
 * the caller decides whether to count that as degraded.
 */
export function assessContingency(
  activity: ActivityEnvInfo,
  forecast: ForecastResult | null
): ContingencyAssessment {
  const env = classifyEnv(activity.indoorOutdoor);
  const rainRisk = forecast?.poor === true;

  if (env !== "outdoor" || !activity.weatherSensitive) {
    return { env, atRisk: false, rainRisk, reason: "indoor_or_weatherproof" };
  }
  if (!rainRisk) {
    return { env, atRisk: false, rainRisk, reason: "forecast_ok_or_unknown" };
  }
  return { env, atRisk: true, rainRisk, reason: "outdoor_match_poor_forecast" };
}

/** A ranked alternative activity for the same slot. */
export interface AltActivity {
  entityId: number;
  rank: number;
  indoorOutdoor: ExperienceEnv | null;
  weatherSensitive: boolean;
}

/**
 * Pick the best weather-safe replacement from a slot's ranked candidates: the
 * lowest-rank (highest-ranked) candidate that is indoor or not weather-sensitive
 * and is not the currently-matched entity. Returns null when none qualifies.
 */
export function pickIndoorAlternative(
  matchedEntityId: number,
  alternatives: readonly AltActivity[]
): AltActivity | null {
  const safe = alternatives
    .filter((a) => a.entityId !== matchedEntityId)
    .filter((a) => classifyEnv(a.indoorOutdoor) === "indoor" || !a.weatherSensitive)
    .sort((a, b) => a.rank - b.rank);
  return safe[0] ?? null;
}

/**
 * Build a concise, PII-free admin-review note (template-only, hard rail §15).
 * Names the recommended indoor alternative when one exists, else asks for manual
 * handling.
 */
export function buildContingencyNote(
  forecast: ForecastResult,
  recommended: AltActivity | null
): string {
  const wx = `rain ${forecast.rainProbabilityMax}%, wind ${forecast.windspeedMax} km/h`;
  return recommended
    ? `Outdoor match at weather risk (${wx}). Recommend indoor alternative ` +
        `(activity #${recommended.entityId}, rank ${recommended.rank}). Admin review.`
    : `Outdoor match at weather risk (${wx}). No indoor alternative ranked — ` +
        `manual admin handling required.`;
}
