/**
 * Shared outbound-HTTP helper (review F1).
 *
 * Every external call in the worker (WhatsApp Graph, FCM, Resend, Open-Meteo,
 * Slack, partner webhooks) previously ran with NO timeout, so a single hung
 * provider socket could stall an entire sequential dispatch sweep indefinitely
 * — the sweep drains rows one at a time and one stuck `fetch` blocks the rest.
 *
 * `fetchWithTimeout` is a thin wrapper that arms `AbortSignal.timeout(ms)` on the
 * request. When the deadline elapses the underlying fetch rejects with a
 * TimeoutError (an AbortError-family DOMException) — exactly the shape every call
 * site's existing try/catch already treats as a transport failure. So a hung
 * socket becomes a prompt, gracefully-degraded error instead of an indefinite
 * hang; no retry/degradation semantics change.
 *
 * The injected `fetchImpl` is threaded through (defaulting to global `fetch`) so
 * the worker's dependency-injection test seams keep working unchanged — mirrors
 * the inline `AbortSignal.timeout` already used in api/src/lib/gcpIdentity.ts.
 */

/** Third-party provider send APIs — WhatsApp Graph, FCM (token + send), Resend. */
export const PROVIDER_TIMEOUT_MS = 10_000;

/** Weather forecast provider (Open-Meteo) — a soft matching signal; fail fast. */
export const WEATHER_TIMEOUT_MS = 5_000;

/** Internal alerting + partner webhooks — Slack incoming-webhook, partner POST. */
export const ALERT_TIMEOUT_MS = 5_000;

/**
 * Like `fetch`, but aborts the request after `timeoutMs`. Merges an
 * `AbortSignal.timeout` into `init` (any caller-supplied fields are preserved)
 * and delegates to `fetchImpl` (default: global `fetch`; injected in tests).
 */
export function fetchWithTimeout(
  input: Parameters<typeof fetch>[0],
  init: Parameters<typeof fetch>[1],
  timeoutMs: number,
  fetchImpl: typeof fetch = fetch,
): ReturnType<typeof fetch> {
  return fetchImpl(input, { ...init, signal: AbortSignal.timeout(timeoutMs) });
}
