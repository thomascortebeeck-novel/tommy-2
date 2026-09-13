/**
 * E2E test mode (J7, spec D8) — ONE flag, ONE place.
 *
 * `E2E_TEST_MODE=1` is understood by BOTH services/api and services/worker via
 * this helper. When it is on, test-friendly defaults cascade WITHOUT needing
 * the individual vars (explicit env always wins where noted):
 *
 *   - lead-time validation allows same-day bookings (MIN_LEAD_DAYS → 0),
 *   - partner confirm timeout defaults to 30 s
 *     (PARTNER_CONFIRM_TIMEOUT_MS still wins if explicitly set),
 *   - day-of offsets compressed (as if DAYOF_OFFSETS_COMPRESSED=1),
 *   - MAIL_TRANSPORT defaults to 'capture', WHATSAPP_TRANSPORT to 'capture'
 *     ('resend' + test mode is forced back to 'capture' with a loud warning —
 *     tests must never send real email, hard rail §24.2),
 *   - API auth bypass: `Authorization: Bearer e2e-uid:<uid>` accepted.
 *
 * HARD REFUSAL: when NODE_ENV === 'production' the flag is ignored — this
 * function returns false and logs a warning regardless of E2E_TEST_MODE.
 */

/** Partner-confirm timeout used when test mode is on and
 *  PARTNER_CONFIRM_TIMEOUT_MS is not explicitly set (spec D8: 24h → 30s). */
export const E2E_PARTNER_CONFIRM_TIMEOUT_MS = 30_000;

/**
 * True iff E2E_TEST_MODE=1 AND we are not in a production build.
 *
 * Reads the passed env (defaults to process.env) at call time, so tests can
 * toggle it and services never cache a stale answer. In production the flag
 * is hard-refused: returns false and warns loudly (every call — an
 * E2E_TEST_MODE=1 in prod is a misconfiguration worth repeated noise).
 */
export function isE2ETestMode(
  env: Record<string, string | undefined> = process.env,
): boolean {
  if (env["E2E_TEST_MODE"] !== "1") return false;
  if (env["NODE_ENV"] === "production") {
    console.warn(
      "[test-mode] E2E_TEST_MODE=1 is set but NODE_ENV=production — " +
        "test mode is HARD-REFUSED in production; flag ignored.",
    );
    return false;
  }
  return true;
}
