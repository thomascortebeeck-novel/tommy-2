/**
 * Day-of weather-contingency sweep (NOVA-17). Surfaces at-risk outdoor bookings
 * + an indoor alternative for admin review; never touches booking state.
 */
import type { WorkerDeps } from "../deps.js";
import { CONTINGENCY_WINDOW_DAYS } from "@novel/shared";
import { getForecastSafe } from "../matching/weather.js";
import {
  assessContingency,
  pickIndoorAlternative,
  buildContingencyNote,
  type AltActivity,
} from "../matching/contingency.js";

export interface ContingencySummary {
  /** confirmed/day-of bookings (with an outdoor weather-sensitive match) inspected. */
  processed: number;
  /** bookings flagged at weather risk (a contingency row was newly recorded). */
  flagged: number;
  /** of those flagged, how many got an indoor alternative recommendation. */
  recommended: number;
  /** bookings skipped because the weather provider was unavailable. */
  degraded: number;
}

/**
 * Day-of weather-contingency sweep (NOVA-17). For every confirmed/day-of booking
 * whose date is within `CONTINGENCY_WINDOW_DAYS` of `now`:
 *   1. tags its matched activity indoor/outdoor;
 *   2. for an outdoor + weather_sensitive match, re-checks the live forecast for
 *      that evening (cached; null when the provider is down → counted `degraded`
 *      and skipped — graceful degradation);
 *   3. if poor weather is forecast, prefers an indoor alternative from the
 *      booking's ranked candidates and records ONE `booking_contingency` row for
 *      admin review (UNIQUE booking_id + ON CONFLICT → idempotent re-runs).
 *
 * The locked state machine is never touched and nobody is auto-contacted: the
 * sweep surfaces the risk + recommendation for the admin to action.
 */
export async function handleContingency(now: Date, deps: WorkerDeps): Promise<ContingencySummary> {
  const { dbQuery, dbWithTransaction, fetchImpl } = deps;
  const summary: ContingencySummary = { processed: 0, flagged: 0, recommended: 0, degraded: 0 };

  // Confirmed/day-of bookings whose evening is inside the look-ahead window, with
  // their matched activity slot + that activity's env flags + location joined in.
  const { rows: due } = await dbQuery<{
    booking_id: number;
    date: string;
    slot_id: number;
    matched_entity_id: number;
    indoor_outdoor: "indoor" | "outdoor" | null;
    weather_sensitive: boolean;
    lat: number;
    lng: number;
    home_lat: number | null;
    home_lng: number | null;
  }>(
    `SELECT b.booking_id, b.date::text AS date, bs.slot_id, bs.matched_entity_id,
            a.indoor_outdoor, a.weather_sensitive, a.lat, a.lng,
            b.home_lat, b.home_lng
       FROM bookings b
       JOIN booking_slots bs
         ON bs.booking_id = b.booking_id AND bs.slot_type = 'activity'
        AND bs.matched_entity_id IS NOT NULL
       JOIN activities a ON a.activity_id = bs.matched_entity_id
      WHERE b.status IN ('confirmed','day_of')
        AND b.date >= ($1::timestamptz::date)
        AND b.date <= ($1::timestamptz::date + $2::int)`,
    [now.toISOString(), CONTINGENCY_WINDOW_DAYS]
  );

  for (const row of due) {
    // Only outdoor + weather-sensitive matches can be at risk — skip the rest
    // without spending a forecast lookup.
    const env = row.indoor_outdoor === "outdoor" ? "outdoor" : "indoor";
    if (env !== "outdoor" || !row.weather_sensitive) continue;

    summary.processed++;

    const lat = row.lat ?? row.home_lat ?? 51.2194;
    const lng = row.lng ?? row.home_lng ?? 4.4025;
    const forecast = await getForecastSafe(row.date, lat, lng, {
      fetchImpl: fetchImpl ?? fetch,
    });
    if (!forecast) {
      // Provider unavailable → degrade gracefully, don't flag on missing data.
      summary.degraded++;
      continue;
    }

    const assessment = assessContingency(
      { indoorOutdoor: row.indoor_outdoor, weatherSensitive: row.weather_sensitive },
      forecast
    );
    if (!assessment.atRisk) continue;

    // Prefer an indoor alternative from the booking's already-ranked candidates.
    const { rows: altRows } = await dbQuery<{
      entity_id: number;
      rank: number;
      indoor_outdoor: "indoor" | "outdoor" | null;
      weather_sensitive: boolean;
    }>(
      `SELECT mc.entity_id, mc.rank, a.indoor_outdoor, a.weather_sensitive
         FROM match_candidates mc
         JOIN activities a ON a.activity_id = mc.entity_id
        WHERE mc.booking_id = $1 AND mc.slot_type = 'activity'
        ORDER BY mc.rank ASC`,
      [row.booking_id]
    );
    const alternatives: AltActivity[] = altRows.map((a) => ({
      entityId: a.entity_id,
      rank: a.rank,
      indoorOutdoor: a.indoor_outdoor,
      weatherSensitive: a.weather_sensitive,
    }));
    const recommended = pickIndoorAlternative(row.matched_entity_id, alternatives);
    const note = buildContingencyNote(forecast, recommended);

    // Record ONE contingency row per booking for admin review. UNIQUE booking_id
    // + ON CONFLICT DO NOTHING makes the sweep idempotent across re-runs.
    await dbWithTransaction(async (client) => {
      const { rows: inserted } = await client.query<{ id: number }>(
        `INSERT INTO booking_contingency
           (booking_id, slot_id, matched_entity_id, recommended_entity_id,
            rain_probability, windspeed, status, note)
         VALUES ($1, $2, $3, $4, $5, $6, 'needs_review', $7)
         ON CONFLICT (booking_id) DO NOTHING
         RETURNING id`,
        [
          row.booking_id,
          row.slot_id,
          row.matched_entity_id,
          recommended?.entityId ?? null,
          Math.round(forecast.rainProbabilityMax),
          forecast.windspeedMax,
          note,
        ]
      );
      if (inserted.length > 0) {
        summary.flagged++;
        if (recommended) summary.recommended++;
      }
    });
  }

  return summary;
}
