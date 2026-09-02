import React, { useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "../auth/AuthContext";
import { getPendingIntent } from "../lib/pendingIntent";
import { api } from "../lib/api";
import { resolveOnboardingPath, type MeResponse } from "../lib/onboardingRedirect";

// Mirrors OnboardingGuard's gate (2026-07-20) — kept in sync there, not
// re-exported, since this is the only other place that needs it.
const REQUIRE_PHONE_VERIFY = import.meta.env["VITE_REQUIRE_PHONE_VERIFY"] === "1";
import { useSeo } from "../components/Seo";
import { Logo } from "../components/ui/Logo";
import { Button } from "../components/ui/Button";
import { Sparkle } from "../components/ui/Sparkle";
import { ConsentCheckboxes } from "../components/ui/ConsentCheckboxes";

const CONSENT_PENDING_KEY = "novel-consent-pending";

/**
 * The Google "G" mark, drawn inline so the button needs no extra asset/network
 * request. Decorative (the button carries its own accessible label), so it's
 * aria-hidden and keeps Google's four brand colours regardless of the Mystery
 * palette around it.
 */
function GoogleGlyph() {
  return (
    <svg aria-hidden="true" viewBox="0 0 18 18" className="h-5 w-5" focusable="false">
      <path
        fill="#4285F4"
        d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62Z"
      />
      <path
        fill="#34A853"
        d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.84.86-3.04.86-2.34 0-4.32-1.58-5.03-3.7H.96v2.33A9 9 0 0 0 9 18Z"
      />
      <path
        fill="#FBBC05"
        d="M3.97 10.72a5.4 5.4 0 0 1 0-3.44V4.95H.96a9 9 0 0 0 0 8.1l3.01-2.33Z"
      />
      <path
        fill="#EA4335"
        d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.58A9 9 0 0 0 .96 4.95l3.01 2.33C4.68 5.16 6.66 3.58 9 3.58Z"
      />
    </svg>
  );
}

export function SignInPage() {
  const { t } = useTranslation();
  useSeo("signin");
  const { signIn, signUp, signInWithGoogle } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();

  // Preserve the full target location (pathname + search), so a deep link such
  // as `/book?type=duo` survives sign-in.
  const from = (location.state as { from?: Location })?.from ?? "/home";

  // J2 (spec D2): a browse-page pick parked before auth ("Add to my booking"
  // as a guest) outranks the default /home landing — the booking flow consumes
  // it and arrives prefilled. An explicit deep-link target still wins.
  const postAuthTarget = () => (from === "/home" && getPendingIntent() ? "/book" : from);

  /**
   * 2026-07-22 fix: decide the real destination BEFORE navigating, instead of
   * always landing on /home and letting OnboardingGuard bounce un-onboarded
   * accounts onward — that produced a visible /home → /onboarding URL flash
   * on every fresh signup, Google signup, and any sign-out-mid-onboarding →
   * sign-in-again cycle. A fresh email signup is deterministically new (no
   * network round-trip needed); sign-in and Google both cover ambiguous
   * new-or-returning accounts, so they check /me once up front and route
   * directly. Network failure fails open to postAuthTarget(), matching
   * OnboardingGuard's own fail-open policy — this is a UX nicety, not a
   * security boundary; OnboardingGuard still catches anything missed here.
   */
  async function resolvePostAuthDestination(isFreshSignup: boolean): Promise<string | Location> {
    if (isFreshSignup) return "/onboarding";
    try {
      const me = await queryClient.fetchQuery({
        queryKey: ["me"],
        queryFn: () => api.get<MeResponse>("/me"),
        staleTime: 5 * 60 * 1000,
      });
      return resolveOnboardingPath(me, { requirePhoneVerify: REQUIRE_PHONE_VERIFY }) ?? postAuthTarget();
    } catch {
      return postAuthTarget();
    }
  }

  // The same card handles returning sign-in AND first-time email/password sign-up.
  // Initial mode comes from the route (/signup + /register land in sign-up mode,
  // /signin in login mode); the in-page toggle flips it after that. Google (above)
  // always covers both in one tap.
  const isSignupPath = location.pathname === "/signup" || location.pathname === "/register";
  const [mode, setMode] = useState<"signin" | "signup">(isSignupPath ? "signup" : "signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [marketingOptIn, setMarketingOptIn] = useState(false);

  const isSignup = mode === "signup";

  function toggleMode() {
    setMode((m) => (m === "signup" ? "signin" : "signup"));
    setError(null);
  }

  // Map Firebase sign-up error codes to friendly, brand-voice copy. Anything we
  // don't recognise falls back to the calm generic line.
  function signupErrorMessage(err: unknown): string {
    switch ((err as { code?: string })?.code) {
      case "auth/email-already-in-use":
        return t("signin.errorEmailInUse");
      case "auth/weak-password":
        return t("signin.errorWeakPassword");
      case "auth/invalid-email":
        return t("signin.errorInvalidEmail");
      default:
        return t("signin.errorSignupGeneric");
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (isSignup) {
        await signUp(email, password);
        // Persist BOTH consent answers for OnboardingPage to commit via POST /me/consent.
        // The DB user row doesn't exist yet at this point (created lazily, on
        // whichever endpoint OnboardingPage calls first — /me/consent, /quiz,
        // etc. all self-heal via ensureUserRow) — localStorage bridges the gap,
        // and because the answers travel along, the onboarding consent step
        // hides its checkbox rows for email signups instead of re-asking
        // (termsAccepted is necessarily true here: the submit button is
        // disabled without it).
        localStorage.setItem(CONSENT_PENDING_KEY, JSON.stringify({ termsAccepted: true, marketingOptIn }));
        navigate("/onboarding", { replace: true });
      } else {
        await signIn(email, password);
        navigate(await resolvePostAuthDestination(false), { replace: true });
      }
    } catch (err) {
      setError(isSignup ? signupErrorMessage(err) : t("signin.error"));
    } finally {
      setLoading(false);
    }
  }

  // Same handler covers sign-in AND first-time sign-up: Google auto-creates the
  // account for a new user, and the app's logged-in flow handles a profile with no
  // prior data. A blocked popup falls back to a redirect inside `signInWithGoogle`,
  // which navigates away — so the post-call `navigate` only runs on the popup path.
  // New-or-returning is ambiguous here, so resolvePostAuthDestination's eager
  // /me check (rather than a fixed isFreshSignup) decides for both cases —
  // GET /me's own ensureUserRow call creates the row for a brand-new Google
  // signup, so tasteProfileDone correctly comes back false and routes straight
  // to /onboarding without ever visiting /home.
  async function handleGoogle() {
    setError(null);
    setGoogleLoading(true);
    try {
      await signInWithGoogle();
      navigate(await resolvePostAuthDestination(false), { replace: true });
    } catch {
      setError(t("signin.googleError"));
    } finally {
      setGoogleLoading(false);
    }
  }

  // Magenta-focus glass field. Centralised so the email/password inputs stay
  // identical and the focus ring never drifts back to the legacy periwinkle.
  const fieldClass =
    "w-full px-4 py-3 rounded-novel border border-cream-deep bg-white/80 text-ink transition focus:outline-none focus:ring-2 focus:ring-magenta focus:border-magenta";

  return (
    <div className="relative min-h-screen bg-cream flex flex-col items-center justify-center px-4 py-12 overflow-hidden">
      {/* Decorative violet→magenta aurora behind the glass card. Purely decorative
          (aria-hidden), GPU-cheap (animates transform only — no layout/paint), and
          motion-safe-gated so prefers-reduced-motion visitors get a calm static wash.
          This is what the card's backdrop-blur frosts over. */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <div
          className="absolute -left-[15%] -top-[12%] h-[55vh] w-[55vh] rounded-full opacity-30 blur-3xl will-change-transform motion-safe:animate-[novel-hero-drift_20s_ease-in-out_infinite]"
          style={{ background: "var(--novel-gradient-01)" }}
        />
        <div
          className="absolute -right-[12%] bottom-[2%] h-[50vh] w-[50vh] rounded-full opacity-25 blur-3xl will-change-transform motion-safe:animate-[novel-hero-drift_26s_ease-in-out_infinite_reverse]"
          style={{ background: "var(--novel-gradient-02)" }}
        />
      </div>

      {/* Glass card on the warm off-white bg — soft long shadow, hairline border. */}
      <div
        className="relative z-10 w-full max-w-sm rounded-novel-lg p-8 shadow-novel-long"
        style={{
          background: "var(--novel-glass)",
          backdropFilter: "blur(var(--novel-glass-blur))",
          WebkitBackdropFilter: "blur(var(--novel-glass-blur))",
          border: "1px solid var(--novel-hairline)",
        }}
      >
        <div className="flex flex-col items-center gap-3 mb-8">
          <Sparkle size={32} />
          <Logo size="lg" animatedGradient />
          <h1 className="font-sans text-2xl font-bold text-ink">
            {isSignup ? t("signin.createTitle") : t("signin.title")}
          </h1>
          <p className="font-hand text-ink-soft text-center">
            {isSignup ? t("signin.createSubtitle") : t("signin.subtitle")}
          </p>
        </div>

        {/* Continue with Google — sign-in AND first-time sign-up. Neutral white
            surface with the Google glyph (intentionally NOT the Mystery gradient,
            per Google's brand rules); the focus-visible ring still uses the shared
            violet/magenta token so keyboard focus matches the rest of the form. */}
        <button
          type="button"
          onClick={handleGoogle}
          disabled={googleLoading || loading}
          className={`flex w-full items-center justify-center gap-3 rounded-novel-pill border border-cream-deep bg-white px-6 py-3 font-sans font-semibold text-ink shadow-novel transition ${
            googleLoading || loading
              ? "cursor-not-allowed opacity-60"
              : "cursor-pointer hover:bg-cream"
          } focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-magenta focus-visible:ring-offset-2 focus-visible:ring-offset-cream`}
        >
          {googleLoading ? (
            <span className="h-5 w-5 rounded-full border-2 border-current border-t-transparent motion-safe:animate-spin" />
          ) : (
            <GoogleGlyph />
          )}
          {t("signin.google")}
        </button>

        {/* "or" divider between the Google CTA and the email/password form. */}
        <div className="my-6 flex items-center gap-4" aria-hidden="true">
          <span className="h-px flex-1 bg-cream-deep" />
          <span className="text-sm font-hand text-ink-soft">{t("signin.or")}</span>
          <span className="h-px flex-1 bg-cream-deep" />
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1">
            <label className="block text-sm font-medium text-ink" htmlFor="email">
              {t("signin.email")}
            </label>
            <input
              id="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={fieldClass}
            />
          </div>

          <div className="space-y-1">
            <label className="block text-sm font-medium text-ink" htmlFor="password">
              {t("signin.password")}
            </label>
            <input
              id="password"
              type="password"
              autoComplete={isSignup ? "new-password" : "current-password"}
              required
              minLength={isSignup ? 6 : undefined}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={fieldClass}
            />
          </div>

          {isSignup && (
            <ConsentCheckboxes
              termsAccepted={termsAccepted}
              marketingOptIn={marketingOptIn}
              onTermsChange={setTermsAccepted}
              onMarketingChange={setMarketingOptIn}
            />
          )}

          {error && (
            <p className="text-sm text-red-600 bg-red-50 rounded-novel px-3 py-2">{error}</p>
          )}

          <Button
            type="submit"
            variant="primary"
            size="lg"
            shape="pill"
            loading={loading}
            disabled={isSignup && !termsAccepted}
            className="w-full"
          >
            {loading
              ? isSignup
                ? t("signin.loadingSignup")
                : t("signin.loading")
              : isSignup
                ? t("signin.submitSignup")
                : t("signin.submit")}
          </Button>
        </form>

        {/* Toggle between returning sign-in and first-time sign-up. A button (not a
            link) since it changes in-page state rather than navigating. */}
        <p className="mt-8 text-center text-sm text-ink-soft font-hand">
          {isSignup ? t("signin.haveAccount") : t("signin.noAccount")}{" "}
          <button
            type="button"
            onClick={toggleMode}
            className="text-magenta-deep underline hover:text-periwinkle transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-magenta rounded-novel"
          >
            {isSignup ? t("signin.toSignin") : t("signin.toSignup")}
          </button>
        </p>
      </div>
    </div>
  );
}
