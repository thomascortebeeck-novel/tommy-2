/**
 * Shared client-side critical alerter (NOVA-269) — the web seam for the project's
 * Slack notifier.
 *
 * The API/worker post to #claude-errors via `SLACK_WEBHOOK_URL`, but the browser
 * can't hold that secret. So this util forwards to an OPTIONAL ingest endpoint
 * (`VITE_ALERT_ENDPOINT`, which relays to Slack server-side) and ALWAYS
 * `console.error`s, so an unexpected failure is never silently swallowed
 * (CLAUDE.md observability rule). Reporting itself must never throw back into the
 * caller — the console line is the guaranteed floor.
 */
const ALERT_ENDPOINT = import.meta.env.VITE_ALERT_ENDPOINT as string | undefined;

export function notifyCritical(
  scope: string,
  error: unknown,
  meta?: Record<string, unknown>,
): void {
  const message = error instanceof Error ? error.message : String(error);

  // Never swallow — always log. This is the floor even when no relay is configured.
  // eslint-disable-next-line no-console
  console.error(`[notifyCritical] ${scope}: ${message}`, meta ?? {});

  if (!ALERT_ENDPOINT) return;

  try {
    const body = JSON.stringify({ scope, message, meta: meta ?? {}, source: "web" });
    // Prefer sendBeacon (survives page unload); fall back to keepalive fetch.
    if (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
      navigator.sendBeacon(ALERT_ENDPOINT, body);
    } else if (typeof fetch === "function") {
      void fetch(ALERT_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body,
        keepalive: true,
      }).catch(() => {
        /* relay failure is non-fatal — the console.error above already recorded it */
      });
    }
  } catch {
    /* reporting must never throw — the console.error above is the guaranteed record */
  }
}
