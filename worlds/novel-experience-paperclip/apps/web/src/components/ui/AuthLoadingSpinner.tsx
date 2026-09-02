/**
 * Shared loading state for the auth/onboarding gate chain (ProtectedRoute →
 * OnboardingGuard → the /onboarding route's own chunk load). Previously each
 * link in that chain rendered its own copy of this markup, and the /onboarding
 * route itself fell through to the app-wide PageSkeleton (a hero+card layout
 * built for platform pages) while its lazy chunk downloaded — so a freshly
 * registered user saw this spinner, then a mismatched skeleton, then the real
 * onboarding UI: a visible flash/glitch (2026-07-21 prod finding). Using this
 * one spinner everywhere in the chain makes the whole redirect sequence read
 * as a single continuous load.
 */
export function AuthLoadingSpinner() {
  return (
    <div
      className="min-h-screen flex items-center justify-center"
      role="status"
      aria-live="polite"
    >
      <span className="font-marker text-ink text-2xl animate-pulse">novel?</span>
    </div>
  );
}
