/**
 * UTM attribution capture (marketing-attribution-gtm) — last-touch model.
 *
 * Captures utm_* params from the landing URL into localStorage so a later
 * purchase can be attributed back to a campaign/source. Gated behind
 * analytics consent (Phase 1 consent store, NOVA-269): capture is a no-op
 * until the visitor has explicitly opted into analytics. A URL with no
 * utm_* params never touches the stored value — only a fresh utm-bearing
 * landing overwrites it (last-touch, full replace rather than merge).
 */
import { isAnalyticsAllowed } from "./consent";
import { notifyCritical } from "./notify";

export const ATTRIBUTION_KEY = "novel_attribution";

const UTM_KEYS = ["utm_source", "utm_medium", "utm_campaign"] as const;
type UtmKey = (typeof UTM_KEYS)[number];

export interface Attribution {
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  ts: string;
}

/**
 * Parse `search` (a location.search-style string, with or without a leading
 * "?") for utm_* params and persist them — replacing any prior value
 * (last-touch) — when analytics consent is granted. No-op when consent is
 * absent, or when none of the recognised utm_* keys are present; either way
 * an existing stored value is left untouched.
 */
export function captureAttribution(search: string): void {
  if (!isAnalyticsAllowed()) return;

  const params = new URLSearchParams(search);
  const captured: Partial<Record<UtmKey, string>> = {};
  for (const key of UTM_KEYS) {
    const value = params.get(key);
    if (value !== null) captured[key] = value;
  }

  if (Object.keys(captured).length === 0) return;

  const payload: Attribution = { ...captured, ts: new Date().toISOString() };
  try {
    localStorage.setItem(ATTRIBUTION_KEY, JSON.stringify(payload));
  } catch (err) {
    // Private mode / quota / blocked storage — never crash the caller for this.
    notifyCritical("attribution.persist", err);
  }
}

/** Read the stored attribution. Returns null when absent, corrupt, or blocked. */
export function getAttribution(): Attribution | null {
  try {
    const raw = localStorage.getItem(ATTRIBUTION_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as Attribution;
  } catch (err) {
    // Corrupt entry or storage access denied — surface it, never swallow.
    notifyCritical("attribution.read", err);
    return null;
  }
}

/** Remove the stored attribution. */
export function clearAttribution(): void {
  try {
    localStorage.removeItem(ATTRIBUTION_KEY);
  } catch (err) {
    notifyCritical("attribution.clear", err);
  }
}
