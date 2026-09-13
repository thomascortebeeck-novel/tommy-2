/**
 * Consent-gated analytics (NOVA-269).
 *
 * The hard rule (GDPR/ePrivacy): NO analytics event leaves the browser and NO
 * telemetry cookie is set until the visitor has explicitly opted in. `track()`
 * enforces that — it is a no-op (the sink is never invoked) while consent is
 * undecided or analytics is off. There is no real provider wired yet; the sink is
 * pluggable so a Plausible/GA adapter can drop in later (and tests can inject a spy)
 * without touching call sites.
 */
import { isAnalyticsAllowed } from "./consent";
import { notifyCritical } from "./notify";

export interface AnalyticsEvent {
  name: string;
  props?: Record<string, unknown>;
}

export type AnalyticsSink = (event: AnalyticsEvent) => void;

/**
 * Default sink. In DEV it logs so events are observable while building; in PROD this
 * is where a real analytics provider is wired. It is NEVER reached pre-consent
 * because `track()` short-circuits first.
 */
const defaultSink: AnalyticsSink = (event) => {
  if (import.meta.env.DEV) {
    // eslint-disable-next-line no-console
    console.debug("[analytics]", event.name, event.props ?? {});
  }
};

let sink: AnalyticsSink = defaultSink;

/** Wire a real analytics provider (or inject a spy in tests). */
export function setAnalyticsSink(next: AnalyticsSink): void {
  sink = next;
}

/** Restore the default sink (test cleanup). */
export function resetAnalyticsSink(): void {
  sink = defaultSink;
}

/**
 * Fire an analytics event — but ONLY after an explicit analytics opt-in. Pre-consent
 * this is a hard no-op: the sink is never called, nothing is stored, nothing leaves
 * the browser. Returns whether the event was actually dispatched, so callers/tests
 * can assert the gate.
 */
export function track(name: string, props?: Record<string, unknown>): boolean {
  if (!isAnalyticsAllowed()) return false;
  try {
    sink({ name, props });
    return true;
  } catch (err) {
    // A broken sink must not break the app or the calling flow.
    notifyCritical("analytics.track", err, { event: name });
    return false;
  }
}
