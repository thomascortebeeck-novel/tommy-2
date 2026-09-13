/**
 * History-based exclusion — PRD §6.1, FR-BROWSE-2.
 * Excludes entities the user has experienced in the last HISTORY_WINDOW_DAYS.
 */
import { HISTORY_WINDOW_DAYS } from "@novel/shared";

export interface HistoryRow {
  entity_id: number;
  entity_type: "activity" | "restaurant";
  done_at: Date;
}

/**
 * Returns true if the entity should be excluded (already in history window).
 */
export function isExcludedByHistory(
  entityId: number,
  entityType: "activity" | "restaurant",
  history: HistoryRow[]
): boolean {
  const windowMs = HISTORY_WINDOW_DAYS * 24 * 60 * 60 * 1000;
  const cutoff = new Date(Date.now() - windowMs);
  return history.some(
    (h) =>
      h.entity_id === entityId &&
      h.entity_type === entityType &&
      h.done_at >= cutoff
  );
}
