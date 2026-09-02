/**
 * Day-of variable sequence builder (J6, spec D7).
 *
 * Pure and side-effect-free: given the booking's legs (ordered by
 * booking_slots.confirmed_time — restaurant-first and activity-first both work
 * naturally), the admin-editable dayof_plan and the offsets config, it derives
 * the full ordered list of day-of WhatsApp steps (step_key, trigger, template,
 * scheduled_for, per-leg template params). The /tasks/dayof handler persists
 * these idempotently; every message stays template-only and interstitials are
 * capped at DAYOF_MAX_INTERSTITIALS_PER_POSITION per position (governance).
 */
import {
  DEFAULT_DAYOF_PLAN,
  DAYOF_MAX_INTERSTITIALS_PER_POSITION,
  type DayofPlan,
  type DayofPlanLeg,
} from "@novel/shared";
import { startInstant, brusselsUtcOffset } from "./schedule.js";
import { haversineKm, travelMinutes } from "../matching/geo.js";
import type { DayofOffsets } from "./offsets.js";
import type { TemplateId, TemplateParams } from "../templates.js";

/** One matched booking slot, as needed to sequence the evening. */
export interface DayofLegInput {
  slotType: "activity" | "restaurant";
  name: string | null;
  address: string | null;
  /** Venue fun_fact — newline-separated when the venue has several facts. */
  funFact: string | null;
  /** booking_slots.confirmed_time (exact partner-confirmed slot), when known. */
  confirmedTime: Date | null;
  /** activities.duration_min, when known (restaurants have none). */
  durationMin: number | null;
  /** booking_slots.matched_entity_id — flows v2 venue-attached game gating. */
  entityId?: number | null;
  /** Venue descriptions (Phase 2 tokens) — optional, day-of flow path only. */
  descriptionNl?: string | null;
  descriptionEn?: string | null;
  /** Venue coordinates (Phase 4) — enable travel-aware transit gaps and
   *  {{travel_minutes}} estimates. Optional; absent → fixed-gap fallback. */
  lat?: number | null;
  lng?: number | null;
  /** Venue image_url (NOVA-315) — feeds the media_source resolution in the
   *  day-of sweep (twin of address for directions_target). */
  imageUrl?: string | null;
}

/** One scheduled day-of message, ready to render + enqueue. */
export interface DayofSequenceStep {
  stepKey: string;
  trigger: string;
  templateId: TemplateId;
  scheduledFor: Date;
  /** Leg-specific params; the handler merges booking-level base params under these. */
  params: TemplateParams;
}

/**
 * Order legs by confirmed_time. A leg without a confirmed_time falls back to
 * the experience start instant, with activity-before-restaurant as tiebreak so
 * the legacy activity→restaurant assumption is preserved when nothing is known.
 */
export function orderLegsByConfirmedTime(
  legs: ReadonlyArray<DayofLegInput>,
  expStart: Date,
): DayofLegInput[] {
  const key = (l: DayofLegInput): number =>
    l.confirmedTime?.getTime() ?? expStart.getTime() + (l.slotType === "activity" ? 0 : 1);
  return [...legs].sort((a, b) => key(a) - key(b));
}

/**
 * Split a venue fun_fact field into individual fact lines (newline-separated),
 * bounded by both the requested count and the governance cap (3 per position).
 */
export function splitFunFacts(funFact: string | null, requested: number): string[] {
  if (!funFact || requested <= 0) return [];
  const cap = Math.min(requested, DAYOF_MAX_INTERSTITIALS_PER_POSITION);
  return funFact
    .split(/\r?\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0)
    .slice(0, cap);
}

/** The computed timing anchors of one booking's evening (flows v2 shares
 *  these with the legacy builder — single source of timeline truth). */
export interface DayofAnchors {
  revealAt: Date;
  /** Per leg k: when that leg's directions/handover message fires. */
  handoverAt: Date[];
  legStart: Date[];
  legEnd: Date[];
}

/**
 * Derive the evening's timing anchors from ORDERED legs (use
 * orderLegsByConfirmedTime first). Extracted from buildDayofSequence so the
 * flows v2 segment resolver reuses the identical math.
 */
/** Booking shape a custom day-of template must match (comm-flow redesign):
 *  which of the four shapes ORDERED legs represent. null when no matched legs
 *  (booking not ready) → no custom template is selected. */
export function customShapeForLegs(
  orderedLegs: ReadonlyArray<DayofLegInput>,
): "activity" | "restaurant" | "activity_restaurant" | "restaurant_activity" | null {
  if (orderedLegs.length === 0) return null;
  if (orderedLegs.length === 1) return orderedLegs[0]!.slotType;
  return orderedLegs[0]!.slotType === "activity" ? "activity_restaurant" : "restaurant_activity";
}

/** Venue-to-venue transit estimate in ms (Phase 4): haversine + mode speed
 *  when both legs carry coordinates, clamped to a sane 5-45 min band;
 *  otherwise the fixed configured gap. */
export function legTransitMs(
  from: DayofLegInput | undefined,
  to: DayofLegInput | undefined,
  offsets: DayofOffsets,
  travelMode: "car" | "public" | "walk" | "bike" | null | undefined,
): number {
  if (from?.lat == null || from?.lng == null || to?.lat == null || to?.lng == null) {
    return offsets.transitGapMs;
  }
  const km = haversineKm({ lat: from.lat, lng: from.lng }, { lat: to.lat, lng: to.lng });
  const min = travelMinutes(km, travelMode ?? "bike");
  return Math.max(5, Math.min(45, Math.round(min))) * 60_000;
}

export function computeAnchors(
  legs: ReadonlyArray<DayofLegInput>,
  date: string,
  startTimePref: string | null,
  offsets: DayofOffsets,
  travelMode?: "car" | "public" | "walk" | "bike" | null,
  /** Per-flow editable start time HH:MM (comm-flow canvas); overrides the
   *  offsets.revealHour default when set. */
  revealTime?: string | null,
): DayofAnchors {
  const expStart = startInstant(date, startTimePref);
  const revealClock = revealTime ?? `${String(offsets.revealHour).padStart(2, "0")}:00`;
  const revealAt = new Date(`${date}T${revealClock}:00${brusselsUtcOffset(date)}`);

  const handoverAt: Date[] = [];
  const legStart: Date[] = [];
  const legEnd: Date[] = [];
  for (let k = 0; k < legs.length; k++) {
    const leg = legs[k]!;
    handoverAt[k] =
      k === 0
        ? revealAt
        : new Date(legEnd[k - 1]!.getTime() + legTransitMs(legs[k - 1], leg, offsets, travelMode));
    legStart[k] = leg.confirmedTime ?? (k === 0 ? expStart : handoverAt[k]!);
    const durationMs =
      leg.durationMin != null ? leg.durationMin * 60_000 : offsets.defaultLegDurationMs;
    legEnd[k] = new Date(legStart[k]!.getTime() + durationMs);
  }
  return { revealAt, handoverAt, legStart, legEnd };
}

export interface BuildDayofSequenceInput {
  /** Booking date YYYY-MM-DD. */
  date: string;
  /** bookings.start_time_pref, e.g. "20:00" (null → 20:00). */
  startTimePref: string | null;
  /** Matched legs (any order — sorted internally by confirmed_time). */
  legs: ReadonlyArray<DayofLegInput>;
  /** Parsed bookings.dayof_plan; null → DEFAULT_DAYOF_PLAN. */
  plan: DayofPlan | null;
  offsets: DayofOffsets;
}

/**
 * Build the complete ordered day-of message sequence for one booking.
 *
 * Per leg k (confirmed_time order):
 *  - a directions/handover message with THAT leg's venue: leg 1 = morning
 *    reveal (day_of_reveal), leg 2 = post-leg handover (dayof_post_activity)
 *    fired at leg-1 end + transit gap;
 *  - `beforeFacts` standalone fun-fact interstitials while traveling to the
 *    leg, spaced interstitialGapMs after its handover (max 3, template-only,
 *    skipped when the venue has no fun_fact);
 *  - when `afterGameOffer`, the dinner-game offer once the leg wraps up:
 *    settled at the next leg (start + seatedBuffer) or, for the last leg,
 *    at leg end + seatedBuffer.
 *
 * Null plan reproduces the legacy timings exactly (reveal / post-activity /
 * game-offer instants are unchanged) plus the default single leg-1 fact.
 */
export function buildDayofSequence(input: BuildDayofSequenceInput): DayofSequenceStep[] {
  const { date, startTimePref, plan, offsets } = input;
  const expStart = startInstant(date, startTimePref);
  const legs = orderLegsByConfirmedTime(input.legs, expStart);
  if (legs.length === 0) return [];

  const effective = plan ?? DEFAULT_DAYOF_PLAN;

  // ── timing anchors per leg (shared with the flows v2 resolver) ───────────
  const { handoverAt, legStart, legEnd } = computeAnchors(legs, date, startTimePref, offsets);

  // ── steps ─────────────────────────────────────────────────────────────────
  const steps: DayofSequenceStep[] = [];
  const noLeg: DayofPlanLeg = { beforeFacts: 0, afterGameOffer: false };

  for (let k = 0; k < legs.length; k++) {
    const leg = legs[k]!;
    const legPlan = effective.legs[k] ?? noLeg;

    // Directions/handover message with THIS leg's venue.
    if (k === 0) {
      steps.push({
        stepKey: "day_of_reveal",
        trigger: "day_of_reveal",
        templateId: "user_dayof_whatsapp",
        scheduledFor: handoverAt[0]!,
        params: {
          firstVenueName: leg.name ?? undefined,
          firstVenueAddress: leg.address ?? undefined,
          secondVenueName: legs[1]?.name ?? undefined,
        },
      });
    } else {
      steps.push({
        stepKey: k === 1 ? "dayof_post_activity" : `dayof_post_activity_leg${k + 1}`,
        trigger: "dayof_post_activity",
        templateId: "user_dayof_post_activity",
        scheduledFor: handoverAt[k]!,
        params: {
          nextVenueName: leg.name ?? undefined,
          nextVenueAddress: leg.address ?? undefined,
          prevSlotType: legs[k - 1]!.slotType,
        },
      });
    }

    // Interstitial facts while traveling to this leg (capped at 3/position).
    const facts = splitFunFacts(leg.funFact, legPlan.beforeFacts);
    facts.forEach((fact, i) => {
      steps.push({
        stepKey: `dayof_fact_leg${k + 1}_${i + 1}`,
        trigger: "dayof_fun_fact",
        templateId: "user_dayof_fun_fact",
        scheduledFor: new Date(
          handoverAt[k]!.getTime() + (i + 1) * offsets.interstitialGapMs,
        ),
        params: { funFact: fact },
      });
    });

    // Game offer once this leg wraps up.
    if (legPlan.afterGameOffer) {
      const at =
        k + 1 < legs.length
          ? new Date(legStart[k + 1]!.getTime() + offsets.seatedBufferMs)
          : new Date(legEnd[k]!.getTime() + offsets.seatedBufferMs);
      steps.push({
        stepKey:
          k === 0 ? "dayof_dinner_game_offer" : `dayof_dinner_game_offer_leg${k + 1}`,
        trigger: "dayof_dinner_game_offer",
        templateId: "user_dayof_game_offer",
        scheduledFor: at,
        params: {},
      });
    }
  }

  // Chronological order (stable for equal instants).
  return steps
    .map((s, i) => ({ s, i }))
    .sort((a, b) => a.s.scheduledFor.getTime() - b.s.scheduledFor.getTime() || a.i - b.i)
    .map(({ s }) => s);
}
