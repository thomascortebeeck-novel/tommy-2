/**
 * Guest booking intent (journey J1, spec D2; taxon shape 2026-07-08).
 *
 * Discovery mirrors the booking vocabularies (operator direction): activity
 * CATEGORY pages, restaurant FOOD-TYPE pages and THEME-PRESET pages. Each
 * page's "add to my booking" CTA parks what was picked in localStorage under
 * `novel.pendingIntent` so the signup/onboarding funnel can pick it up later
 * and preload the booking flow:
 *   - kind "category"  → custom mode, one ACTIVITY slot with that category;
 *   - kind "food_type" → custom mode, one RESTAURANT slot with that food type;
 *   - kind "theme"     → theme mode with that themed_experiences preset (slug).
 * The mode picker stays fully changeable on /book — this is prefill, never a
 * decision made on a browse page. Partner venues are never identified
 * (the Novel secret) — intents carry catalog slugs only.
 *
 * Storage is untrusted input: reads are schema-guarded and expiry-checked, and
 * anything malformed or older than 7 days is silently discarded (removed),
 * never thrown. Older shapes (bookingType / mode / themeTag) fail the guard
 * and self-clean.
 */

export const PENDING_INTENT_KEY = "novel.pendingIntent";

/** Intents older than this are stale — the visitor moved on; discard on read. */
export const PENDING_INTENT_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export type PendingIntentKind = "category" | "food_type" | "theme";

const KINDS: readonly string[] = ["category", "food_type", "theme"];
/** Mirror of the API's taxon-slug guard (digits allowed since PR #74 —
 *  "halloween-2026"; this mirror missed that fix and silently dropped any
 *  stored intent for a digit-bearing slug). */
const SLUG_RE = /^[a-z][a-z0-9_-]{0,49}$/;

export interface PendingIntent {
  kind: PendingIntentKind;
  /** Category slug, food-type slug, or themed_experiences preset slug. */
  value: string;
  /** ISO-8601 timestamp of when the intent was saved. */
  savedAt: string;
}

/** Structural + value guard for a parsed (untrusted) storage payload. */
function isPendingIntent(value: unknown): value is PendingIntent {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v["kind"] === "string" &&
    KINDS.includes(v["kind"]) &&
    typeof v["value"] === "string" &&
    SLUG_RE.test(v["value"]) &&
    typeof v["savedAt"] === "string" &&
    !Number.isNaN(Date.parse(v["savedAt"]))
  );
}

/**
 * Read the pending intent. Returns null (and clears the entry) when the stored
 * value is missing, malformed, or expired (> 7 days old). Never throws — a
 * blocked/corrupt localStorage degrades to "no intent".
 */
export function getPendingIntent(now: Date = new Date()): PendingIntent | null {
  try {
    const raw = localStorage.getItem(PENDING_INTENT_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!isPendingIntent(parsed)) {
      localStorage.removeItem(PENDING_INTENT_KEY);
      return null;
    }
    const age = now.getTime() - Date.parse(parsed.savedAt);
    if (age > PENDING_INTENT_MAX_AGE_MS || age < 0) {
      localStorage.removeItem(PENDING_INTENT_KEY);
      return null;
    }
    return parsed;
  } catch {
    // JSON.parse failure or storage access denied — treat as no intent.
    try {
      localStorage.removeItem(PENDING_INTENT_KEY);
    } catch {
      /* storage fully blocked — nothing to clean */
    }
    return null;
  }
}

/** Persist a fresh intent (savedAt is stamped here). No-op when storage is blocked. */
export function setPendingIntent(intent: Omit<PendingIntent, "savedAt">): void {
  const payload: PendingIntent = { ...intent, savedAt: new Date().toISOString() };
  try {
    localStorage.setItem(PENDING_INTENT_KEY, JSON.stringify(payload));
  } catch {
    /* private mode / quota / blocked storage — the visitor just re-picks after signup */
  }
}

/** Remove the intent (after it has been consumed by the booking flow). */
export function clearPendingIntent(): void {
  try {
    localStorage.removeItem(PENDING_INTENT_KEY);
  } catch {
    /* storage blocked — nothing persisted anyway */
  }
}

/**
 * J2 (spec D2): where should the funnel land after onboarding completes?
 * With a valid stored intent → the booking flow, intent consumed (key cleared)
 * and handed over via router state; without one → the regular home landing.
 */
export function consumePendingIntentTarget(
  now: Date = new Date()
): { to: "/book"; intent: PendingIntent } | { to: "/home"; intent: null } {
  const intent = getPendingIntent(now);
  if (intent) {
    clearPendingIntent();
    return { to: "/book", intent };
  }
  return { to: "/home", intent: null };
}
