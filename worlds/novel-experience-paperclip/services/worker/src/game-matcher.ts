/**
 * Flows v2 — game matching (spec 2026-07-09 §4).
 *
 * Pure and side-effect-free: the day-of sweep loads candidates + aggregates
 * and calls pickGame per matched game slot. Same personalisation machinery as
 * venue matching (identical axisAlignment math over the 5 quiz axes), blended
 * with admin priority and a feedback component:
 *
 *   score    = 0.50·axisAlignment + 0.25·(priority/10) + 0.25·feedback
 *   feedback = 0.5·engagement + 0.5·evening_rating
 *
 * Both feedback halves are sample-gated (≥ MIN_GAME_FEEDBACK_SAMPLES); below
 * the gate they sit at the neutral baseline so new games are neither boosted
 * nor buried. Venue-attached games skip scoring entirely: they are eligible
 * ONLY at their venue and win that slot outright (location suggestions).
 */
import {
  GAME_SCORE_WEIGHTS,
  MIN_GAME_FEEDBACK_SAMPLES,
  GAME_FEEDBACK_NEUTRAL,
  GAME_TYPE_REPEAT_PENALTY,
} from "@novel/shared";
import { axisAlignment } from "./matching/score.js";

export interface GameCandidate {
  family_id: string;
  /** Newest active version of the family — the flow that actually starts. */
  flow_id: string;
  /** The admin-scored 5 axes (game_profiles). */
  axes: Record<string, number>;
  timing_tags: string[];
  priority: number;
  game_type: string;
  attached_activity_id: number | null;
  attached_restaurant_id: number | null;
  /** Family-level engagement aggregates from whatsapp_flow_state. */
  offered: number;
  accepted: number;
  completed: number;
  /** Family-level inherited evening ratings (experience_review via state bookings). */
  rating_count: number;
  rating_mean: number | null;
  total_plays: number;
}

/** Engagement half: accept rate + completion rate over offers, gated. */
export function gameEngagement(g: Pick<GameCandidate, "offered" | "accepted" | "completed">): number {
  if (g.offered < MIN_GAME_FEEDBACK_SAMPLES) return GAME_FEEDBACK_NEUTRAL;
  return 0.5 * (g.accepted / g.offered) + 0.5 * (g.completed / g.offered);
}

/** Evening-rating half: mean overall 1–5 rescaled to [0,1], gated. */
export function gameEveningRating(g: Pick<GameCandidate, "rating_count" | "rating_mean">): number {
  if (g.rating_count < MIN_GAME_FEEDBACK_SAMPLES || g.rating_mean === null) {
    return GAME_FEEDBACK_NEUTRAL;
  }
  return (g.rating_mean - 1) / 4;
}

/** The full blend for one candidate (no filters — pickGame applies those). */
export function scoreGame(userAxes: Record<string, number>, g: GameCandidate): number {
  const feedback = 0.5 * gameEngagement(g) + 0.5 * gameEveningRating(g);
  return (
    GAME_SCORE_WEIGHTS.axisAlignment * axisAlignment(userAxes, g.axes) +
    GAME_SCORE_WEIGHTS.priority * (g.priority / 10) +
    GAME_SCORE_WEIGHTS.feedback * feedback
  );
}

export interface PickGameInput {
  userAxes: Record<string, number>;
  candidates: GameCandidate[];
  /** The slot's timing tag (segment mapped to the game taxonomy). */
  segmentTag: string;
  /** Families this user has EVER played (any booking, any version). */
  playedFamilies: Set<string>;
  /** Already picked for other slots of this same evening. */
  pickedThisEvening: { families: Set<string>; types: Set<string> };
  /** The booking's resolved venue for this slot's leg. */
  legVenue: { activityId: number | null; restaurantId: number | null };
}

export interface PickGameResult {
  pick: GameCandidate | null;
  reason?: string;
}

/**
 * Pick the game for one matched slot:
 *  1. hard filters — timing tag, never played (family-level), not already
 *     picked this evening, venue-attached games only at their venue;
 *  2. venue-attached survivor → wins outright (priority desc tiebreak);
 *  3. else highest blend score, with a soft penalty when the game_type was
 *     already picked this evening; ties → least played, then family_id asc.
 */
export function pickGame(input: PickGameInput): PickGameResult {
  const { userAxes, segmentTag, playedFamilies, pickedThisEvening, legVenue } = input;

  const eligible = input.candidates.filter((g) => {
    if (!g.timing_tags.includes(segmentTag)) return false;
    if (playedFamilies.has(g.family_id)) return false;
    if (pickedThisEvening.families.has(g.family_id)) return false;
    if (g.attached_activity_id !== null && g.attached_activity_id !== legVenue.activityId) return false;
    if (g.attached_restaurant_id !== null && g.attached_restaurant_id !== legVenue.restaurantId) return false;
    return true;
  });
  if (eligible.length === 0) return { pick: null, reason: "no_candidate" };

  const attached = eligible.filter(
    (g) => g.attached_activity_id !== null || g.attached_restaurant_id !== null,
  );
  if (attached.length > 0) {
    attached.sort((a, b) => b.priority - a.priority || a.family_id.localeCompare(b.family_id));
    return { pick: attached[0]! };
  }

  const scored = eligible.map((g) => {
    let score = scoreGame(userAxes, g);
    if (pickedThisEvening.types.has(g.game_type)) score += GAME_TYPE_REPEAT_PENALTY;
    return { g, score };
  });
  scored.sort(
    (a, b) =>
      b.score - a.score ||
      a.g.total_plays - b.g.total_plays ||
      a.g.family_id.localeCompare(b.g.family_id),
  );
  return { pick: scored[0]!.g };
}
