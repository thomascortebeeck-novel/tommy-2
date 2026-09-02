/** Ranking helpers — sort, cap, assign rank 1..n (PRD §FR-MATCH-2, §FR-MATCH-3). */
import { MAX_CANDIDATES } from "@novel/shared";

export interface ScoredCandidate {
  entityId: number;
  slotType: "activity" | "restaurant";
  score: number;
  [key: string]: unknown;
}

export interface RankedCandidate extends ScoredCandidate {
  rank: number;
}

/**
 * Sort `scored` descending by score, take top `MAX_CANDIDATES` (≤10),
 * assign rank 1..n.
 */
export function rankCandidates(scored: ScoredCandidate[]): RankedCandidate[] {
  return [...scored]
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_CANDIDATES)
    .map((c, i) => ({ ...c, rank: i + 1 }));
}

/**
 * J2 (spec D2): rank with an optional preferred-entity pin. When the preferred
 * entity is present in `scored` (i.e. it passed the eligibility FILTER) it is
 * placed at rank 1 with its REAL score — no faked bonus — and the rest rank by
 * score behind it (still capped at MAX_CANDIDATES total). When the preferred
 * entity is absent (ineligible or unknown) ranking is untouched and
 * `pinnedEntityId` is null so callers can tag `breakdown.pinned` truthfully.
 */
export function rankCandidatesWithPin(
  scored: ScoredCandidate[],
  preferredEntityId: number | null | undefined
): { ranked: RankedCandidate[]; pinnedEntityId: number | null } {
  const pin =
    preferredEntityId == null
      ? undefined
      : scored.find((c) => c.entityId === preferredEntityId);
  if (!pin) return { ranked: rankCandidates(scored), pinnedEntityId: null };

  const rest = scored
    .filter((c) => c.entityId !== preferredEntityId)
    .sort((a, b) => b.score - a.score)
    .slice(0, Math.max(0, MAX_CANDIDATES - 1));
  return {
    ranked: [pin, ...rest].map((c, i) => ({ ...c, rank: i + 1 })),
    pinnedEntityId: pin.entityId,
  };
}
