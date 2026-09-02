/**
 * Consent-gated Google Tag Manager loader (marketing-attribution-gtm, spec §5).
 *
 * GTM — and everything it in turn loads (ads pixels, remarketing tags) — is
 * advertising telemetry, so it must never fire before an explicit advertising
 * opt-in (consent.ts, GDPR/ePrivacy default-deny). `ensureGtmLoaded` injects
 * the GTM loader script at most once per page load (module-level guard) and
 * only when BOTH advertising consent is granted AND a container id
 * (`VITE_GTM_ID`) is configured. `pushDataLayer` is the single gate every
 * dataLayer push — including the purchase event in purchaseEvent.ts — goes
 * through: it lazily creates `window.dataLayer`, but only once consent
 * allows it, so an undecided/opted-out visitor never gets even an empty
 * array set (nothing observable added to `window` pre-consent).
 */
import { isAdvertisingAllowed } from "./consent";

declare global {
  interface Window {
    dataLayer?: unknown[];
  }
}

/** Module-level once-per-page guard — a second call must never double-inject. */
let gtmInjected = false;

/**
 * Push an event/object onto `window.dataLayer`, creating it lazily. Hard
 * no-op unless advertising consent is granted — `window.dataLayer` is left
 * untouched (never created) when it isn't.
 */
export function pushDataLayer(obj: Record<string, unknown>): void {
  if (!isAdvertisingAllowed()) return;
  window.dataLayer = window.dataLayer ?? [];
  window.dataLayer.push(obj);
}

/**
 * Inject the GTM loader (`gtm.js?id=<VITE_GTM_ID>`), replicating the standard
 * GTM snippet: seed `dataLayer` with the `gtm.start`/`gtm.js` bootstrap event,
 * then append the script tag. At most once per page load. No-op — nothing
 * added to the DOM or dataLayer — when advertising consent is absent or
 * `VITE_GTM_ID` is unset/blank.
 */
export function ensureGtmLoaded(): void {
  if (gtmInjected) return;
  if (!isAdvertisingAllowed()) return;

  const containerId = import.meta.env.VITE_GTM_ID as string | undefined;
  if (!containerId) return;

  pushDataLayer({ "gtm.start": Date.now(), event: "gtm.js" });

  const script = document.createElement("script");
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(containerId)}`;
  document.head.appendChild(script);

  gtmInjected = true;
}

/** Test seam: reset the once-per-page injection guard between tests. */
export function __resetGtmForTests(): void {
  gtmInjected = false;
}
