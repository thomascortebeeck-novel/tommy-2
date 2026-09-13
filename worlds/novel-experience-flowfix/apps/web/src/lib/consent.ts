/**
 * Cookie-consent store (NOVA-269) — GDPR / ePrivacy compliant.
 *
 * The EU rule: analytics/telemetry cookies may only fire AFTER an explicit opt-in.
 * So the default is "undecided, analytics OFF" and stays that way until the visitor
 * makes a choice. Strictly-necessary cookies need no consent and are always on.
 *
 * This is a tiny framework-agnostic observable store (subscribe + snapshot) so it
 * can gate the analytics util (plain function calls) AND back a React component via
 * `useSyncExternalStore` (see useConsent.ts) from one source of truth. The choice is
 * persisted to localStorage and versioned, so a future policy change can re-prompt.
 */
import { notifyCritical } from "./notify";

export const CONSENT_KEY = "novel-consent";
/**
 * Bump when the cookie policy materially changes — invalidates stored choices, re-prompts.
 * v2 (NOVA-311) added the `advertising` category; a stored v1 entry has no opinion on it,
 * so it is treated as undecided rather than silently defaulting advertising to off.
 */
export const CONSENT_VERSION = 2;

export interface ConsentState {
  /** Strictly-necessary cookies — always on, cannot be declined (no consent required). */
  necessary: true;
  /** Analytics/telemetry — defaults OFF; true only after an explicit opt-in (ePrivacy). */
  analytics: boolean;
  /** Advertising (GTM load + hashed-id purchase push) — defaults OFF; explicit opt-in only. */
  advertising: boolean;
  /** Whether the visitor has made an explicit choice yet (drives banner visibility). */
  decided: boolean;
}

interface StoredConsent {
  v: number;
  analytics: boolean;
  advertising: boolean;
  ts: string;
}

const UNDECIDED: ConsentState = Object.freeze({
  necessary: true,
  analytics: false,
  advertising: false,
  decided: false,
});

const listeners = new Set<() => void>();

/** Read + validate the persisted choice. A corrupt/stale entry degrades to undecided. */
function readStorage(): ConsentState {
  try {
    const raw = localStorage.getItem(CONSENT_KEY);
    if (!raw) return UNDECIDED;
    const parsed = JSON.parse(raw) as Partial<StoredConsent>;
    // A choice saved under an older policy version (e.g. pre-advertising-category v1)
    // is treated as undecided so we re-ask rather than assume an opinion it never gave.
    if (
      parsed.v !== CONSENT_VERSION ||
      typeof parsed.analytics !== "boolean" ||
      typeof parsed.advertising !== "boolean"
    ) {
      return UNDECIDED;
    }
    return {
      necessary: true,
      analytics: parsed.analytics,
      advertising: parsed.advertising,
      decided: true,
    };
  } catch (err) {
    // Blocked/corrupt storage — surface it, never swallow. Fall back to the safe default.
    notifyCritical("consent.read", err);
    return UNDECIDED;
  }
}

// Initialised from storage at module load (a returning visitor keeps their choice).
let state: ConsentState = readStorage();

function persist(next: ConsentState): void {
  try {
    const payload: StoredConsent = {
      v: CONSENT_VERSION,
      analytics: next.analytics,
      advertising: next.advertising,
      ts: new Date().toISOString(),
    };
    localStorage.setItem(CONSENT_KEY, JSON.stringify(payload));
  } catch (err) {
    // Private mode / quota / blocked storage. The in-memory choice still gates
    // analytics for this session, so we report and carry on rather than crash.
    notifyCritical("consent.persist", err);
  }
}

function commit(next: ConsentState): void {
  state = next;
  for (const listener of listeners) listener();
}

/** Current consent snapshot. Stable reference until a choice changes (safe for React). */
export function getConsent(): ConsentState {
  return state;
}

/** Whether the visitor has made an explicit choice (false → show the banner). */
export function hasDecided(): boolean {
  return state.decided;
}

/** The single gate the analytics util checks before firing anything. */
export function isAnalyticsAllowed(): boolean {
  return state.decided && state.analytics;
}

/** The single gate the GTM load + hashed-id purchase push check before firing anything. */
export function isAdvertisingAllowed(): boolean {
  return state.decided && state.advertising;
}

/** Record an explicit, granular choice and persist it. */
export function setConsent(analytics: boolean, advertising: boolean): void {
  const next: ConsentState = { necessary: true, analytics, advertising, decided: true };
  persist(next);
  commit(next);
}

/** "Accept all" — opt into analytics and advertising. */
export function acceptAll(): void {
  setConsent(true, true);
}

/** "Only essentials" — record the decision, keep analytics and advertising off. */
export function rejectNonEssential(): void {
  setConsent(false, false);
}

/**
 * Re-hydrate `advertising` from the account's stored opt-in (called at login).
 * Only applies once the visitor has already made an explicit cookie choice — an
 * undecided visitor still gets the banner; a login must never silently "decide"
 * cookie consent on their behalf.
 */
export function hydrateAdvertisingFromAccount(optIn: boolean): void {
  if (!state.decided) return;
  const next: ConsentState = { ...state, advertising: optIn };
  persist(next);
  commit(next);
}

/** Subscribe to consent changes; returns an unsubscribe fn (for useSyncExternalStore). */
export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Test seam: re-hydrate in-memory state from storage (after clearing it between tests). */
export function __resetConsentForTests(): void {
  commit(readStorage());
}
