/**
 * Single source of truth for "where does this account still need to go in
 * onboarding?" — shared by OnboardingGuard (catches anyone who lands on a
 * gated route mid-onboarding) and SignInPage (decides the post-auth
 * destination up front, so a fresh signup / Google signup / a sign-out
 * mid-onboarding followed by sign-in never visibly passes through /home
 * first — 2026-07-22 finding: that hop was a visible URL flash).
 */
export interface MeResponse {
  tasteProfileDone: boolean;
  termsAccepted: boolean;
  phoneVerified?: boolean;
}

export interface OnboardingRedirectOptions {
  /** Mirrors OnboardingGuard's VITE_REQUIRE_PHONE_VERIFY gate. */
  requirePhoneVerify: boolean;
}

/**
 * Returns the /onboarding sub-path the account still needs, or `null` if
 * onboarding is fully complete (caller should proceed to its normal
 * destination). `me` undefined/null means "unknown yet" (e.g. request still
 * in flight) — also resolves to `null` so callers fail open rather than
 * loop, matching OnboardingGuard's existing fail-open policy.
 */
export function resolveOnboardingPath(
  me: MeResponse | null | undefined,
  { requirePhoneVerify }: OnboardingRedirectOptions
): string | null {
  if (!me) return null;
  if (me.tasteProfileDone === false) return "/onboarding";
  if (me.tasteProfileDone && me.termsAccepted === false) return "/onboarding?step=consent";
  if (requirePhoneVerify && me.tasteProfileDone && me.termsAccepted && me.phoneVerified === false) {
    return "/onboarding?step=phone";
  }
  return null;
}
