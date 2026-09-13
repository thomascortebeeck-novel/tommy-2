/**
 * Matching handler (POST /tasks/match). Loads the booking + taste profile +
 * catalog, applies the hard-gate filters (exposure/accessibility/dietary/age),
 * scores + ranks candidates, and persists them while advancing booking status.
 */
import type { WorkerDeps } from "../deps.js";
import { assertTransition, splitUserRestrictions, type BookingStatus } from "@novel/shared";
import { haversineKm } from "../matching/geo.js";
import { getForecastCached, deriveWeatherHint } from "../matching/weather.js";
import { filterCandidate } from "../matching/filters.js";
import { isExcludedByHistory, type HistoryRow } from "../matching/exclusion.js";
import { scoreMatch, type RatingAggregate, type MatchScoreBreakdown } from "../matching/match-score.js";
import { loadMatchWeights } from "../matching/match-weights.js";
import { rankCandidatesWithPin } from "../matching/rank.js";
import { deriveRationaleTags } from "../matching/rationale.js";

export async function handleMatch(bookingId: number, deps: WorkerDeps): Promise<void> {
  const { dbQuery, dbWithTransaction, fetchImpl } = deps;

  // Load booking
  const { rows: bookingRows } = await dbQuery<{
    booking_id: number;
    user_id: number;
    type: string;
    group_size: number;
    budget_tier: number;
    date: string;
    home_lat: number | null;
    home_lng: number | null;
    max_distance_km: number | null;
    travel_mode: "car" | "public" | "walk" | null;
    status: string;
    accessibility_needs: string[];
    language: string;
    occasion: string | null;
  }>(
    `SELECT booking_id, user_id, type, group_size, budget_tier, date::text AS date,
            home_lat, home_lng, max_distance_km, travel_mode,
            status, accessibility_needs, language, occasion
     FROM bookings WHERE booking_id = $1`,
    [bookingId]
  );
  const booking = bookingRows[0];
  if (!booking) throw new Error(`Booking ${bookingId} not found`);

  // NOVA-19: the booking occasion nudges matching toward fitting vibes.
  const occasion: string | null = booking.occasion ?? null;
  // NOVA-19: config-driven match weights (env-tunable; defaults = locked §6.2).
  const matchWeights = loadMatchWeights();

  // NOVA-10: aggregate venue/experience ratings feed the matching nudge. Keyed
  // by `${slot_type}:${entity_id}`; absent in older DBs → empty map → no bonus.
  const ratingByEntity = new Map<string, RatingAggregate>();
  try {
    const { rows: ratingRows } = await dbQuery<{
      slot_type: string;
      entity_id: number;
      review_count: number | string;
      avg_rating: number | string;
    }>(
      `SELECT slot_type, entity_id, review_count, avg_rating FROM entity_rating_aggregate`,
      []
    );
    for (const r of ratingRows) {
      ratingByEntity.set(`${r.slot_type}:${r.entity_id}`, {
        avgRating: Number(r.avg_rating),
        reviewCount: Number(r.review_count),
      });
    }
  } catch {
    // non-fatal: proceed without rating nudge (e.g. pre-NOVA-10 schema).
  }

  // Advance status: queued → matching (if queued), then matching → …
  await dbWithTransaction(async (client) => {
    const { rows: lockRows } = await client.query<{ status: string }>(
      `SELECT status FROM bookings WHERE booking_id = $1 FOR UPDATE`,
      [bookingId]
    );
    const currentStatus = lockRows[0]?.status as BookingStatus | undefined;
    if (!currentStatus) throw new Error(`Booking ${bookingId} not found`);

    if (currentStatus === "queued") {
      assertTransition("queued", "matching");
      await client.query(
        `UPDATE bookings SET status = 'matching' WHERE booking_id = $1`,
        [bookingId]
      );
    }
  });

  // Load slots (preferred_entity_id: J2 detail-page pick, pinned when eligible)
  const { rows: slotRows } = await dbQuery<{
    slot_id: number;
    slot_type: "activity" | "restaurant";
    chosen_category: string | null;
    preferred_entity_id: number | null;
  }>(
    `SELECT slot_id, slot_type, chosen_category, preferred_entity_id
     FROM booking_slots WHERE booking_id = $1`,
    [bookingId]
  );

  // Load user taste profile
  const { rows: tasteRows } = await dbQuery<{
    axis_active_calm: number;
    axis_handson_spectator: number;
    axis_novelty_comfort: number;
    axis_heady_sensory: number;
    axis_lively_intimate: number;
    category_vector: Record<string, number>;
  }>(
    `SELECT axis_active_calm, axis_handson_spectator, axis_novelty_comfort,
            axis_heady_sensory, axis_lively_intimate, category_vector
     FROM user_taste_profile WHERE user_id = $1`,
    [booking.user_id]
  );
  const taste = tasteRows[0];
  const userAxes: Record<string, number> = taste
    ? {
        active_calm: taste.axis_active_calm,
        handson_spectator: taste.axis_handson_spectator,
        novelty_comfort: taste.axis_novelty_comfort,
        heady_sensory: taste.axis_heady_sensory,
        lively_intimate: taste.axis_lively_intimate,
      }
    : {};
  const userCategoryVector: Record<string, number> =
    (taste?.category_vector as Record<string, number> | null) ?? {};

  // Restriction model (2026-07-24): classify the user's stored restrictions —
  // fears/physical from user_restrictions + dietary/allergy from
  // user_cuisine_blocklist — onto the four matching axes. These now feed the
  // HARD gates in filters.ts (fixes the dead-gate + inverted-dietary bugs); the
  // old model fed only a soft rationale signal.
  const { rows: blockRows } = await dbQuery<{ food_type: string }>(
    `SELECT food_type FROM user_cuisine_blocklist WHERE user_id = $1`,
    [booking.user_id]
  );
  const { rows: profileRestrRows } = await dbQuery<{ restriction: string }>(
    `SELECT restriction FROM user_restrictions WHERE user_id = $1`,
    [booking.user_id]
  );
  const restrictions = splitUserRestrictions([
    ...profileRestrRows.map((r) => r.restriction),
    ...blockRows.map((r) => r.food_type),
  ]);
  // Accessibility hard gate: profile-derived venue flags UNIONED with any
  // booking-form needs (this union is the A1 fix — the gate was fed only the
  // always-empty booking-form array before).
  const accessibilityNeeds = Array.from(
    new Set([...restrictions.accessibilityNeeds, ...(booking.accessibility_needs ?? [])])
  );

  // User age (from users.dob) for the min_age eligibility gate; null → unknown,
  // which never excludes.
  const { rows: ageRows } = await dbQuery<{ age: number | null }>(
    `SELECT date_part('year', age(dob))::int AS age FROM users WHERE user_id = $1`,
    [booking.user_id]
  );
  const userAge = ageRows[0]?.age ?? null;

  // Load user experience history (last HISTORY_WINDOW_DAYS)
  const { rows: historyRows } = await dbQuery<{
    entity_id: number;
    entity_type: "activity" | "restaurant";
    done_at: string;
  }>(
    `SELECT entity_id, entity_type, done_at FROM user_experience_history
     WHERE user_id = $1 AND done_at >= now() - interval '90 days'`,
    [booking.user_id]
  );
  const history: HistoryRow[] = historyRows.map((r) => ({
    entity_id: r.entity_id,
    entity_type: r.entity_type,
    done_at: new Date(r.done_at),
  }));

  const homeLat = booking.home_lat ?? 51.2194;
  const homeLng = booking.home_lng ?? 4.4025;
  const maxDistanceKm = booking.max_distance_km ?? undefined;

  // Get weather forecast for date if needed
  let forecast = undefined;
  if (slotRows.some((s) => s.slot_type === "activity")) {
    try {
      // Cached so a re-match or a same-evening day-of sweep reuses the forecast.
      forecast = await getForecastCached(booking.date, homeLat, homeLng, {
        fetchImpl: fetchImpl ?? fetch,
      });
    } catch {
      // non-fatal: proceed without weather filtering
    }
  }

  // Process each slot
  const allCandidateInserts: Array<{
    slotId: number;
    slotType: "activity" | "restaurant";
    entityId: number;
    score: number;
    rank: number;
    breakdown: MatchScoreBreakdown & { rationaleTag?: string[]; pinned?: boolean; relaxedConstraints?: boolean };
  }> = [];

  for (const slot of slotRows) {
    const chosenCategory = slot.chosen_category;

    if (slot.slot_type === "activity") {
      // Load activity candidates
      const { rows: acts } = await dbQuery<{
        activity_id: number;
        partner_id: number;
        lat: number;
        lng: number;
        price_tier: number;
        capacity_min: number;
        capacity_max: number;
        indoor_outdoor: "indoor" | "outdoor";
        weather_sensitive: boolean;
        accessibility_flags: string[];
        exposure_tags: string[];
        min_age: number | null;
        axis_scores: Record<string, number>;
        category_vector: Record<string, number>;
        theme_tags: string[] | null;
        partner_created_at: string;
      }>(
        `SELECT a.activity_id, a.partner_id, a.lat, a.lng, a.price_tier,
                a.capacity_min, a.capacity_max, a.indoor_outdoor, a.weather_sensitive,
                a.accessibility_flags, a.exposure_tags, a.min_age,
                a.axis_scores, a.category_vector, a.theme_tags,
                p.created_at AS partner_created_at
         FROM activities a
         JOIN partners p ON p.partner_id = a.partner_id`,
        []
      );

      // Load category weights if chosenCategory is set
      const categoryWeightMap = new Map<number, number>();
      if (chosenCategory) {
        const { rows: catRows } = await dbQuery<{ activity_id: number; weight: number }>(
          `SELECT activity_id, weight FROM activity_has_category WHERE category = $1`,
          [chosenCategory]
        );
        for (const r of catRows) {
          categoryWeightMap.set(r.activity_id, r.weight);
        }
      }

      // Hard-gate context. `relaxedCtx` drops the RELAXABLE gates (accessibility
      // + dietary) for the zero-candidate fallback; exposure and min_age stay
      // hard even in fallback — safety and legal age never relax.
      const baseCtx = {
        homeLat,
        homeLng,
        maxDistanceKm,
        budgetTier: booking.budget_tier,
        accessibilityNeeds,
        groupSize: booking.group_size,
        travelMode: booking.travel_mode ?? "car",
        forecast,
        avoidedExposures: restrictions.avoidedExposures,
        dietaryRequirements: restrictions.dietaryRequirements,
        userAge,
      };
      const relaxedCtx = { ...baseCtx, accessibilityNeeds: [], dietaryRequirements: [] };
      const hasRelaxable = accessibilityNeeds.length > 0 || restrictions.dietaryRequirements.length > 0;

      const scored: Array<{ entityId: number; slotType: "activity"; score: number; strict: boolean }> = [];
      const actBreakdowns = new Map<number, MatchScoreBreakdown>();
      for (const act of acts) {
        // Exclusion check
        if (isExcludedByHistory(act.activity_id, "activity", history)) continue;

        const candidate = {
          entityId: act.activity_id,
          slotType: "activity" as const,
          lat: act.lat,
          lng: act.lng,
          priceTier: act.price_tier,
          capacityMin: act.capacity_min,
          capacityMax: act.capacity_max,
          weatherSensitive: act.weather_sensitive,
          indoorOutdoor: act.indoor_outdoor,
          accessibilityFlags: act.accessibility_flags ?? [],
          exposureTags: act.exposure_tags ?? [],
          minAge: act.min_age,
        };
        // Score anything clearing the relaxed gates; remember which also clear
        // the strict gates so the fallback only fires when strict yields none.
        if (!filterCandidate(candidate, relaxedCtx).pass) continue;
        const passesStrict = !hasRelaxable || filterCandidate(candidate, baseCtx).pass;

        // Operator rule (2026-07-08): a picked category is a HARD constraint —
        // only activities carrying that category may match. NULL ("surprise
        // me") keeps the full pool; the weight still shapes ranking within it.
        if (chosenCategory && !categoryWeightMap.has(act.activity_id)) continue;

        const distKm = haversineKm({ lat: homeLat, lng: homeLng }, { lat: act.lat, lng: act.lng });
        const fullBreakdown = scoreMatch(
          {
            userCategoryVector,
            entityCategoryVector: (act.category_vector as Record<string, number>) ?? {},
            userAxes,
            entityAxes: (act.axis_scores as Record<string, number>) ?? {},
            distanceKm: distKm,
            maxDistanceKm: maxDistanceKm ?? 50,
            categoryWeight: chosenCategory ? (categoryWeightMap.get(act.activity_id) ?? null) : null,
            partnerCreatedAt: new Date(act.partner_created_at),
            occasion,
            entityThemeTags: act.theme_tags,
            rating: ratingByEntity.get(`activity:${act.activity_id}`),
            isOutdoor: act.indoor_outdoor === "outdoor",
            forecastPoor: forecast ? (forecast.poor || forecast.cold) : false,
          },
          matchWeights
        );
        actBreakdowns.set(act.activity_id, fullBreakdown);
        scored.push({ entityId: act.activity_id, slotType: "activity" as const, score: fullBreakdown.total, strict: passesStrict });
      }

      // Zero-candidate fallback: if no candidate met the accessibility/dietary
      // hard gates, keep the slot fillable by falling back to the relaxed pool
      // rather than emptying the booking. Exposure/min_age still held.
      const strictScored = scored.filter((s) => s.strict);
      const relaxed = strictScored.length === 0 && scored.length > 0;
      if (relaxed) {
        console.warn(`[worker/match] booking ${bookingId} activity slot ${slot.slot_id}: no candidate met accessibility/dietary constraints; relaxed to keep the slot fillable (${scored.length} fallback candidates)`);
      }
      const finalScored = (relaxed ? scored : strictScored).map(({ entityId, slotType, score }) => ({ entityId, slotType, score }));

      // J2 (spec D2): an eligible preferred entity is pinned at rank 1 with its
      // real score (breakdown.pinned=true); ineligible → normal ranking.
      const { ranked, pinnedEntityId } = rankCandidatesWithPin(finalScored, slot.preferred_entity_id);
      for (const r of ranked) {
        const breakdown = actBreakdowns.get(r.entityId)!;
        const rationaleTag = r.rank === 1
          ? deriveRationaleTags({
              score: breakdown,
              dietaryRestrictions: [...restrictions.dietaryRequirements, ...restrictions.allergyPreferences],
              forecastChecked: forecast !== undefined,
              forecastPoor: forecast?.poor ?? false,
              profileNeedFlags: accessibilityNeeds,
              candidateAccessibilityFlags:
                acts.find((a) => a.activity_id === r.entityId)?.accessibility_flags ?? [],
            })
          : [];
        allCandidateInserts.push({ slotId: slot.slot_id, slotType: "activity", entityId: r.entityId, score: r.score, rank: r.rank, breakdown: { ...breakdown, rationaleTag, ...(r.entityId === pinnedEntityId ? { pinned: true } : {}), ...(relaxed ? { relaxedConstraints: true } : {}) } });
      }
    } else {
      // restaurant slot
      const { rows: rests } = await dbQuery<{
        restaurant_id: number;
        partner_id: number;
        lat: number;
        lng: number;
        price_tier: number;
        capacity_max: number;
        axis_active_calm: number;
        axis_handson_spectator: number;
        axis_novelty_comfort: number;
        axis_heady_sensory: number;
        axis_lively_intimate: number;
        accessibility_flags: string[];
        dietary_options: string[];
        allergy_accommodations: string[];
        min_age: number | null;
        theme_tags: string[] | null;
        partner_created_at: string;
      }>(
        `SELECT r.restaurant_id, r.partner_id, r.lat, r.lng, r.price_tier,
                r.capacity_max, r.axis_active_calm, r.axis_handson_spectator,
                r.axis_novelty_comfort, r.axis_heady_sensory, r.axis_lively_intimate,
                r.accessibility_flags, r.dietary_options, r.allergy_accommodations, r.min_age,
                r.theme_tags, p.created_at AS partner_created_at
         FROM restaurants r
         JOIN partners p ON p.partner_id = r.partner_id`,
        []
      );

      // Load food types per restaurant
      const { rows: ftRows } = await dbQuery<{ restaurant_id: number; food_type: string }>(
        `SELECT restaurant_id, food_type FROM restaurant_has_food_type`,
        []
      );
      const foodTypeMap = new Map<number, string[]>();
      for (const ft of ftRows) {
        const arr = foodTypeMap.get(ft.restaurant_id) ?? [];
        arr.push(ft.food_type);
        foodTypeMap.set(ft.restaurant_id, arr);
      }

      const baseCtx = {
        homeLat,
        homeLng,
        maxDistanceKm,
        budgetTier: booking.budget_tier,
        accessibilityNeeds,
        groupSize: booking.group_size,
        travelMode: booking.travel_mode ?? "car",
        forecast,
        avoidedExposures: restrictions.avoidedExposures,
        dietaryRequirements: restrictions.dietaryRequirements,
        userAge,
      };
      const relaxedCtx = { ...baseCtx, accessibilityNeeds: [], dietaryRequirements: [] };
      const hasRelaxable = accessibilityNeeds.length > 0 || restrictions.dietaryRequirements.length > 0;

      const scored: Array<{ entityId: number; slotType: "restaurant"; score: number; strict: boolean }> = [];
      const restBreakdowns = new Map<number, MatchScoreBreakdown>();
      for (const rest of rests) {
        if (isExcludedByHistory(rest.restaurant_id, "restaurant", history)) continue;

        const foodTypes = foodTypeMap.get(rest.restaurant_id) ?? [];
        const candidate = {
          entityId: rest.restaurant_id,
          slotType: "restaurant" as const,
          lat: rest.lat,
          lng: rest.lng,
          priceTier: rest.price_tier,
          capacityMax: rest.capacity_max,
          accessibilityFlags: rest.accessibility_flags ?? [],
          foodTypes,
          dietaryOptions: rest.dietary_options ?? [],
          minAge: rest.min_age,
        };
        // Score anything clearing the relaxed gates; remember strict passes for
        // the zero-candidate fallback.
        if (!filterCandidate(candidate, relaxedCtx).pass) continue;
        const passesStrict = !hasRelaxable || filterCandidate(candidate, baseCtx).pass;

        // Operator rule (2026-07-08): a picked cuisine is a HARD constraint —
        // only restaurants serving that food type may match. NULL = full pool.
        if (chosenCategory && !foodTypes.includes(chosenCategory)) continue;

        const distKm = haversineKm({ lat: homeLat, lng: homeLng }, { lat: rest.lat, lng: rest.lng });
        // Full 5-axis alignment (2026-07-08): restaurants carry the same five
        // taste-quiz axes as activities. Legacy rows default the new three to 0
        // (neutral) — identical scores to the old 2-axis behaviour.
        const entityAxes: Record<string, number> = {
          active_calm: rest.axis_active_calm,
          handson_spectator: rest.axis_handson_spectator,
          novelty_comfort: rest.axis_novelty_comfort,
          heady_sensory: rest.axis_heady_sensory,
          lively_intimate: rest.axis_lively_intimate,
        };
        const fullBreakdown = scoreMatch(
          {
            userCategoryVector,
            entityCategoryVector: {},
            userAxes,
            entityAxes,
            distanceKm: distKm,
            maxDistanceKm: maxDistanceKm ?? 50,
            // Per-slot cuisine pick (chosen_category = a food type such as
            // "italian"); full §6.2 category weight when the restaurant serves
            // it, neutral otherwise. NULL = "surprise me" — no nudge.
            categoryWeight: chosenCategory
              ? (foodTypes.includes(chosenCategory) ? 1 : null)
              : null,
            partnerCreatedAt: new Date(rest.partner_created_at),
            occasion,
            entityThemeTags: rest.theme_tags,
            rating: ratingByEntity.get(`restaurant:${rest.restaurant_id}`),
            forecastPoor: forecast ? (forecast.poor || forecast.cold) : false,
            userAllergies: restrictions.allergyPreferences,
            venueAllergyAccommodations: rest.allergy_accommodations ?? [],
          },
          matchWeights
        );
        restBreakdowns.set(rest.restaurant_id, fullBreakdown);
        scored.push({ entityId: rest.restaurant_id, slotType: "restaurant" as const, score: fullBreakdown.total, strict: passesStrict });
      }

      // Zero-candidate fallback (same rule as the activity branch): keep the
      // slot fillable rather than emptying the booking when the accessibility/
      // dietary hard gates leave nothing.
      const strictScored = scored.filter((s) => s.strict);
      const relaxed = strictScored.length === 0 && scored.length > 0;
      if (relaxed) {
        console.warn(`[worker/match] booking ${bookingId} restaurant slot ${slot.slot_id}: no candidate met accessibility/dietary constraints; relaxed to keep the slot fillable (${scored.length} fallback candidates)`);
      }
      const finalScored = (relaxed ? scored : strictScored).map(({ entityId, slotType, score }) => ({ entityId, slotType, score }));

      // J2 (spec D2): same pin rule as the activity branch.
      const { ranked, pinnedEntityId } = rankCandidatesWithPin(finalScored, slot.preferred_entity_id);
      for (const r of ranked) {
        const breakdown = restBreakdowns.get(r.entityId)!;
        const rationaleTag = r.rank === 1
          ? deriveRationaleTags({
              score: breakdown,
              dietaryRestrictions: [...restrictions.dietaryRequirements, ...restrictions.allergyPreferences],
              forecastChecked: forecast !== undefined,
              forecastPoor: forecast?.poor ?? false,
              profileNeedFlags: accessibilityNeeds,
              candidateAccessibilityFlags:
                rests.find((x) => x.restaurant_id === r.entityId)?.accessibility_flags ?? [],
            })
          : [];
        allCandidateInserts.push({ slotId: slot.slot_id, slotType: "restaurant", entityId: r.entityId, score: r.score, rank: r.rank, breakdown: { ...breakdown, rationaleTag, ...(r.entityId === pinnedEntityId ? { pinned: true } : {}), ...(relaxed ? { relaxedConstraints: true } : {}) } });
      }
    }
  }

  // Persist candidates + advance status in one transaction.
  await dbWithTransaction(async (client) => {
    // No DELETE (hard rail §24.2). Match is idempotent: if candidates already
    // exist for this booking (a retry), skip insertion rather than re-writing.
    const { rows: existing } = await client.query<{ count: string }>(
      `SELECT count(*)::int AS count FROM match_candidates WHERE booking_id = $1`,
      [bookingId]
    );
    const alreadyPersisted = Number(existing[0]?.count ?? 0) > 0;

    if (!alreadyPersisted) {
      for (const c of allCandidateInserts) {
        await client.query(
          `INSERT INTO match_candidates (booking_id, slot_type, entity_id, score, rank, breakdown)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [bookingId, c.slotType, c.entityId, c.score, c.rank, JSON.stringify(c.breakdown)]
        );
      }
    }

    // Determine next status
    const { rows: lockRows } = await client.query<{ status: string }>(
      `SELECT status FROM bookings WHERE booking_id = $1 FOR UPDATE`,
      [bookingId]
    );
    const currentStatus = lockRows[0]?.status as BookingStatus | undefined;
    if (!currentStatus) throw new Error(`Booking ${bookingId} not found`);

    const nextStatus: BookingStatus =
      allCandidateInserts.length > 0 ? "awaiting_approval" : "no_availability";
    assertTransition(currentStatus as BookingStatus, nextStatus);
    await client.query(
      `UPDATE bookings SET status = $1 WHERE booking_id = $2`,
      [nextStatus, bookingId]
    );
  });
  // NOVA-655: persist weather hint so the booking status UI can surface it.
  // Non-fatal — schema may not have the column on older instances.
  const weatherHint = deriveWeatherHint(forecast ?? null);
  try {
    await dbQuery(
      `UPDATE bookings SET weather_hint = $1 WHERE booking_id = $2`,
      [weatherHint, bookingId]
    );
  } catch {
    // non-fatal
  }
}
