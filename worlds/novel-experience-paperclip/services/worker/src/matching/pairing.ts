/**
 * Multi-booking activity+restaurant pairing (PRD §6, multi slot).
 * Picks the best coherent pair from two ranked lists.
 */
import type { RankedCandidate } from "./rank.js";

export interface Pairing {
  activity: RankedCandidate;
  restaurant: RankedCandidate;
  combinedScore: number;
}

/**
 * Build the best activity+restaurant pairing from two ranked lists.
 * Strategy: take top activity and top restaurant; combined score = average.
 * If either list is empty, returns null.
 */
export function buildPairing(
  activities: RankedCandidate[],
  restaurants: RankedCandidate[]
): Pairing | null {
  const act = activities[0];
  const rest = restaurants[0];
  if (!act || !rest) return null;

  return {
    activity: act,
    restaurant: rest,
    combinedScore: (act.score + rest.score) / 2,
  };
}
