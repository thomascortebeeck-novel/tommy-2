/**
 * Venue-suggestion lifecycle (2026-07-26).
 * Mirrors the booking-status discipline: a fixed status set + a legal-transition
 * map asserted server-side, so the queue can never enter an impossible state.
 */
export const SUGGESTION_STATUSES = [
  "suggested", "approved", "extracting", "needs_review",
  "published", "rejected", "archived",
] as const;
export type SuggestionStatus = (typeof SUGGESTION_STATUSES)[number];

export const SUGGESTION_TRANSITIONS: Record<SuggestionStatus, SuggestionStatus[]> = {
  suggested:    ["approved", "rejected", "archived"],
  approved:     ["extracting", "needs_review", "rejected", "archived"],
  extracting:   ["needs_review", "approved", "rejected", "archived"],
  needs_review: ["published", "approved", "rejected", "archived"],
  published:    ["archived"],
  rejected:     ["suggested", "archived"],
  archived:     [],
};

export function assertSuggestionTransition(from: SuggestionStatus, to: SuggestionStatus): void {
  if (from === to) return;
  if (!SUGGESTION_TRANSITIONS[from]?.includes(to)) {
    throw new Error(`illegal_transition:${from}->${to}`);
  }
}

/** Stable idempotency key: lowercased, diacritics stripped, spaces collapsed, + city. */
export function suggestionDedupeKey(name: string, city: string): string {
  const norm = (s: string): string =>
    s.normalize("NFD").replace(/\p{Diacritic}/gu, "")
      .toLowerCase().trim().replace(/\s+/g, " ");
  return `${norm(name)}::${norm(city)}`;
}
