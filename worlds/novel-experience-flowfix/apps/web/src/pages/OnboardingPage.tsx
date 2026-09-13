import React, { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../lib/api";
import { useAuth } from "../auth/AuthContext";
import { Sparkle } from "../components/ui/Sparkle";
import { Button } from "../components/ui/Button";
import { DoodleScale } from "../components/onboarding/DoodleScale";
import { GifScale } from "../components/onboarding/GifScale";
import { GIF_SCENES, STOCK_SCENES, gifSrc } from "../components/onboarding/gifScenes";
import type { DoodleAxisKey } from "../components/onboarding/doodleScenes";
import { ConsentCheckboxes } from "../components/ui/ConsentCheckboxes";
import { consumePendingIntentTarget } from "../lib/pendingIntent";
import { IS_E2E } from "../lib/e2e";
import { telemetry } from "@novel/shared";
import type { QuizSubmission } from "@novel/shared";

const CONSENT_PENDING_KEY = "novel-consent-pending";

/**
 * OnboardingPage (operator direction §A) — the post-signup taste quiz: a
 * FULL-SCREEN, one-question-per-page experience. No app header or footer
 * (ChromeNav is suppressed on /onboarding). Each question is a DoodleScale:
 * a discrete 5-point axis where every position shows a hand-drawn crayon
 * scene (spec §8). Submits the same QuizSubmission as before; axis values
 * land on {-1, -0.5, 0, 0.5, 1}.
 */

const AXES: DoodleAxisKey[] = [
  "active_calm",
  "handson_spectator",
  "novelty_comfort",
  "heady_sensory",
  "lively_intimate",
];

const CATEGORIES = ["food", "art", "music", "sport", "theatre", "escape_room", "cooking", "nature"];
const NEUTRAL_CATEGORY_VECTOR: Record<string, number> = Object.fromEntries(CATEGORIES.map((c) => [c, 0.5]));

/** Phone is MANDATORY at onboarding — the whole product is delivered over WhatsApp,
 *  so a reachable number is required to complete the flow (E.164-ish: optional +, 8–15 digits). */
function isValidPhone(v: string): boolean {
  return /^\+?[0-9]{8,15}$/.test(v.replace(/[\s()\-.]/g, ""));
}

/**
 * 2026-07-22: onboarding is chrome-free (no Navbar, so no existing sign-out
 * affordance) — someone who started onboarding as the wrong account, or
 * simply wants to bail, previously had no way out short of closing the tab.
 * Signing out here does NOT lose progress: tasteProfileDone stays false in
 * the DB until POST /quiz actually commits, so signing back in re-enters
 * OnboardingGuard/SignInPage's redirect and lands back on /onboarding
 * automatically (see lib/onboardingRedirect.ts) — never stranded on /home.
 * Fixed position so it's available from every onboarding sub-screen without
 * threading it through each early-return branch below.
 */
function OnboardingSignOutLink() {
  const { t } = useTranslation();
  const { signOut } = useAuth();
  const navigate = useNavigate();

  async function handleSignOut() {
    await signOut();
    navigate("/", { replace: true });
  }

  return (
    <button
      type="button"
      onClick={handleSignOut}
      className="fixed top-4 right-4 z-10 font-hand text-sm text-ink-soft underline decoration-dotted hover:text-ink"
    >
      {t("onboarding.signOut")}
    </button>
  );
}

interface MeResponse {
  tasteProfileDone: boolean;
  termsAccepted: boolean;
  phoneVerified?: boolean;
}

function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(
    () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const handler = (e: MediaQueryListEvent) => setReduced(e.matches);
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, []);
  return reduced;
}

export function OnboardingPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const reducedMotion = useReducedMotion();
  // Motion stage is the default (self-hosted meme set, operator decision
  // 2026-07-18 — see gifScenes.ts). ?variant=stock swaps in the licensed
  // Pexels lookalike set; ?variant=doodle keeps the crayon-doodle stage.
  const variant = searchParams.get("variant");
  const sceneSet = variant === "stock" ? STOCK_SCENES : GIF_SCENES;
  const locale = (i18n.language === "nl" ? "nl" : "en") as "nl" | "en";

  // Re-consent mode (?step=consent): legacy accounts whose taste profile is
  // done but whose terms_accepted_at is NULL (they predate the consent step and
  // would 403 on every booking). The quiz pages are skipped and — critically —
  // POST /quiz is NOT sent, so their real taste axes are never overwritten
  // with this page's neutral defaults.
  const consentOnly = searchParams.get("step") === "consent";

  // WhatsApp OTP (operator decision 2026-07-19/20). Build-flag gated: OFF
  // until the Meta "Authentication" template is approved — a plain-text code
  // only reaches users inside the 24h service window, so enforcing earlier
  // would dead-end first-contact signups. E2E builds always skip it.
  const requireOtp = !IS_E2E && import.meta.env["VITE_REQUIRE_PHONE_VERIFY"] === "1";
  // ?step=phone: OnboardingGuard sends users who completed everything except
  // phone verification straight here — quiz and consent are NOT re-submitted.
  const phoneOnly = searchParams.get("step") === "phone";
  // ?step=taste-redo (profile overhaul, spec G3): "Doe de quiz opnieuw" from
  // the profile page. Quiz screens ONLY — the result PATCHes /me/taste-profile
  // (axes-only update) and returns to /profile. Never POSTs /quiz (its
  // additive restriction inserts + neutral vectors are onboarding-only),
  // never re-records consent, never touches the phone step.
  const tasteRedo = searchParams.get("step") === "taste-redo";

  const [step, setStep] = useState(0);
  const [values, setValues] = useState<Record<string, number>>(
    () => Object.fromEntries(AXES.map((key) => [key, 0])),
  );
  const [showConsent, setShowConsent] = useState(consentOnly || phoneOnly);
  const [phone, setPhone] = useState("");
  const [phoneError, setPhoneError] = useState<string | null>(null);
  // OTP stage state (requireOtp only): code entry after the number is saved.
  const [otpStage, setOtpStage] = useState(false);
  const [otpCode, setOtpCode] = useState("");
  const [otpError, setOtpError] = useState<string | null>(null);
  const [resendIn, setResendIn] = useState(0);
  useEffect(() => {
    if (resendIn <= 0) return;
    const id = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(id);
  }, [resendIn]);
  // Consent policy (operator decision 2026-07-19): the funnel asks exactly two
  // things — T&C (required) and marketing (optional) — and asks them in the
  // FIRST phase only. Email signups answer on the signup form; the answers
  // travel here via localStorage (novel-consent-pending, written by
  // SignInPage) because the DB row doesn't exist yet at signup time — this
  // page is where consent gets RECORDED. Anyone arriving without that bridge
  // (Google signups never see the signup form; cleared storage; another
  // device) answers on a consent screen BEFORE the quiz. The final step never
  // asks consent — it only captures the phone. Re-consent mode (?step=consent)
  // keeps its combined screen: a bridge value there would be stale.
  const [pendingConsent] = useState<{ termsAccepted?: boolean; marketingOptIn?: boolean } | null>(() => {
    try {
      const raw = localStorage.getItem(CONSENT_PENDING_KEY);
      return raw ? (JSON.parse(raw) as { termsAccepted?: boolean; marketingOptIn?: boolean }) : null;
    } catch {
      return null;
    }
  });
  const consentBridged = !consentOnly && pendingConsent?.termsAccepted === true;
  const [termsAccepted, setTermsAccepted] = useState(consentBridged);
  const [marketingOptIn, setMarketingOptIn] = useState(pendingConsent?.marketingOptIn ?? false);
  // Pre-quiz consent gate — phase 1 for whoever still owes the answers.
  // phoneOnly mode skips it: those users consented long ago.
  const [consentGate, setConsentGate] = useState(
    !consentBridged && !consentOnly && !phoneOnly && !tasteRedo,
  );

  useEffect(() => {
    void telemetry.emit({ eventType: "quiz_started", locale, props: { surface: "onboarding" } });
  }, []); // mount-only

  const mutation = useMutation({
    mutationFn: async (payload: {
      quiz: QuizSubmission;
      marketingOptIn: boolean;
      phone: string;
    }) => {
      // Phone is mandatory (WhatsApp delivery) — save it first; a 422 here
      // surfaces as an error. phoneOnly mode may keep the stored number.
      if (payload.phone) await api.patch("/me/phone", { phone: payload.phone });
      // Re-consent and phone-only modes never re-submit the quiz (the user's
      // axes already exist and neutral defaults would clobber them).
      if (!consentOnly && !phoneOnly) await api.post("/quiz", payload.quiz);
      // Commit consent after quiz (user row guaranteed to exist from OnboardingGuard → GET /me).
      // J8 bug fix: this is the ONE place the funnel records T&C acceptance, and
      // the API's POST /me/consent (NOVA-3867) is what stamps terms_accepted_at —
      // the PATCH variant only updates marketing/channel prefs, leaving the user
      // unable to book (403 terms_not_accepted). The user cannot reach this step
      // without checking the T&C box, so termsAccepted is always true here.
      // Fire-and-forget: a failure here should not block onboarding completion.
      // Advertising consent is deliberately absent (operator decision
      // 2026-07-19): ad-platform consent is the cookie banner's job
      // (ConsentBanner), not the onboarding flow's. The API treats it as
      // optional, so it is simply omitted here.
      if (!phoneOnly) {
        await api
          .post("/me/consent", {
            termsAccepted: true,
            marketingOptIn: payload.marketingOptIn,
          })
          .catch((err: unknown) => console.error("consent post failed", err));
      }
      localStorage.removeItem(CONSENT_PENDING_KEY);
    },
    onSuccess: () => {
      void telemetry.emit({ eventType: "quiz_completed", locale, props: { surface: "onboarding" } });
      // Also flip termsAccepted — OnboardingGuard checks it (staleTime 5 min),
      // so leaving it false would bounce the user straight back to ?step=consent.
      queryClient.setQueryData<MeResponse>(["me"], (old) =>
        old
          ? { ...old, tasteProfileDone: true, termsAccepted: true }
          : { tasteProfileDone: true, termsAccepted: true },
      );
      queryClient.invalidateQueries({ queryKey: ["me"] });
      // J2 (spec D2): a guest who picked a venue on a detail page before signing
      // up lands straight in the booking flow with that pick preloaded; the
      // stored intent is consumed here (key cleared). Everyone else goes home.
      const target = consumePendingIntentTarget();
      if (target.intent) {
        navigate(target.to, { replace: true, state: { intent: target.intent } });
      } else {
        navigate(target.to, { replace: true });
      }
    },
  });

  // Taste-redo submit (spec G3): axes-only PATCH — tasteProfileDone stays true
  // server-side, so no ["me"] surgery is needed; the profile page just refetches.
  const redoMutation = useMutation({
    mutationFn: async (axes: QuizSubmission["axes"]) =>
      api.patch("/me/taste-profile", { axes }),
    onSuccess: () => {
      void telemetry.emit({ eventType: "quiz_completed", locale, props: { surface: "taste-redo" } });
      void queryClient.invalidateQueries({ queryKey: ["taste-profile"] });
      void queryClient.invalidateQueries({ queryKey: ["profile"] });
      navigate("/profile", { replace: true });
    },
  });

  /** Extract the API's {"error":"..."} slug from a thrown api.ts Error. */
  function apiErrorSlug(err: unknown): string | null {
    const m = err instanceof Error ? /"error"\s*:\s*"([a-z_]+)"/.exec(err.message) : null;
    return m?.[1] ?? null;
  }

  function buildQuiz(): QuizSubmission {
    return {
      axes: {
        active_calm: values["active_calm"] ?? 0,
        handson_spectator: values["handson_spectator"] ?? 0,
        novelty_comfort: values["novelty_comfort"] ?? 0,
        heady_sensory: values["heady_sensory"] ?? 0,
        lively_intimate: values["lively_intimate"] ?? 0,
      },
      categoryVector: NEUTRAL_CATEGORY_VECTOR,
      restrictions: [],
      cuisineBlocklist: [],
      accessibilityNeeds: [],
      themePreferences: [],
    };
  }

  // OTP stage A (requireOtp): save the number, ask Cas to send the code.
  const otpStart = useMutation({
    mutationFn: async (payload: { phone: string }) => {
      if (payload.phone) await api.patch("/me/phone", { phone: payload.phone });
      await api.post("/me/phone/verify-start", {});
    },
    onSuccess: () => {
      setOtpError(null);
      setOtpStage(true);
      setResendIn(60);
    },
    onError: (err: unknown) => {
      const slug = apiErrorSlug(err);
      if (slug === "send_failed") {
        // Meta refused the send (no session window / template pending). Move
        // to the code screen anyway so the hint + resend are available.
        setOtpStage(true);
        setOtpError(t("onboarding.otp.sendFailed"));
        setResendIn(15);
      } else if (slug === "rate_limited" || slug === "daily_cap") {
        setOtpStage(true);
        setOtpError(t("onboarding.otp.rateLimited"));
        setResendIn(60);
      } else {
        setPhoneError(t("onboarding.error"));
      }
    },
  });

  // OTP stage B (requireOtp): check the code, then commit quiz + consent
  // (skipped in phoneOnly mode — those already exist) and route onward.
  const otpVerify = useMutation({
    mutationFn: async (payload: { code: string }) => {
      await api.post("/me/phone/verify-check", { code: payload.code });
      if (!phoneOnly) {
        await api.post("/quiz", buildQuiz());
        await api
          .post("/me/consent", { termsAccepted: true, marketingOptIn })
          .catch((err: unknown) => console.error("consent post failed", err));
      }
      localStorage.removeItem(CONSENT_PENDING_KEY);
    },
    onSuccess: () => {
      void telemetry.emit({ eventType: "quiz_completed", locale, props: { surface: "onboarding" } });
      queryClient.setQueryData<MeResponse>(["me"], (old) =>
        old
          ? { ...old, tasteProfileDone: true, termsAccepted: true, phoneVerified: true }
          : { tasteProfileDone: true, termsAccepted: true, phoneVerified: true },
      );
      queryClient.invalidateQueries({ queryKey: ["me"] });
      const target = consumePendingIntentTarget();
      if (target.intent) {
        navigate(target.to, { replace: true, state: { intent: target.intent } });
      } else {
        navigate(target.to, { replace: true });
      }
    },
    onError: (err: unknown) => {
      const slug = apiErrorSlug(err);
      if (slug === "wrong_code") setOtpError(t("onboarding.otp.wrong"));
      else if (slug === "expired" || slug === "no_code") setOtpError(t("onboarding.otp.expired"));
      else if (slug === "too_many_attempts") setOtpError(t("onboarding.otp.tooMany"));
      else setOtpError(t("onboarding.error"));
    },
  });

  const total = AXES.length;
  const isLast = step === total - 1;
  const axisKey = AXES[step]!;
  const question = t(`onboarding.${axisKey}.q`);

  // 2026-07-21 perf fix: each axis's clips only started downloading once that
  // question was already on screen (confirmed: no prefetch existed anywhere),
  // so every question showed a visible pop-in delay before its scenes loaded.
  // Warm the NEXT axis's clips into the browser cache while the user is still
  // looking at the current one — by the time they click Next, GifScale's
  // <img> tags resolve from cache instead of starting a fresh fetch. Doodle
  // variant is plain SVG/inline art, nothing to prefetch.
  useEffect(() => {
    if (variant === "doodle") return;
    const nextAxis = AXES[step + 1];
    if (!nextAxis) return;
    for (const scene of sceneSet[nextAxis]) {
      const img = new Image();
      img.src = gifSrc(scene.id);
    }
  }, [step, variant, sceneSet]);

  function submit() {
    // phoneOnly may keep the stored number (empty field) — anything typed
    // must still be a valid number.
    const phoneInvalid = phoneOnly ? phone !== "" && !isValidPhone(phone) : !isValidPhone(phone);
    if (phoneInvalid) {
      setPhoneError(t("onboarding.phoneInvalid"));
      return;
    }
    setPhoneError(null);
    if (requireOtp) {
      otpStart.mutate({ phone });
      return;
    }
    mutation.mutate({ phone, quiz: buildQuiz(), marketingOptIn });
  }

  if (mutation.isPending || otpVerify.isPending || redoMutation.isPending) {
    return (
      <div className="min-h-[100dvh] flex flex-col items-center justify-center gap-5 px-4 text-center bg-cream">
        <div className="flex h-20 w-20 items-center justify-center rounded-full bg-novel-01 shadow-novel-lift animate-pulse">
          <Sparkle size={34} color="white" />
        </div>
        <p className="font-hand text-xl text-ink-soft">{t("onboarding.reading")}</p>
      </div>
    );
  }

  // WhatsApp code entry (requireOtp): Cas has sent (or tried to send) the
  // 6-digit code to the number from the previous screen.
  if (otpStage) {
    const codeValid = /^[0-9]{6}$/.test(otpCode.trim());
    return (
      <div className="min-h-[100dvh] bg-cream flex items-center justify-center px-4 py-8">
        <OnboardingSignOutLink />
        <div className="w-full max-w-[480px]">
          <div className="text-center mb-6">
            <div className="flex justify-center mb-2"><Sparkle size={24} /></div>
            <h1 className="font-display font-extrabold text-2xl tracking-tight text-ink">
              {t("onboarding.otp.title")}
            </h1>
            <p className="font-hand text-ink-soft mt-1">{t("onboarding.otp.body")}</p>
          </div>

          <label htmlFor="onboarding-otp" className="block font-display font-bold text-sm text-ink mb-1">
            {t("onboarding.otp.codeLabel")}
          </label>
          <input
            id="onboarding-otp"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            value={otpCode}
            onChange={(e) => {
              setOtpCode(e.target.value.replace(/[^0-9]/g, ""));
              if (otpError) setOtpError(null);
            }}
            placeholder="123456"
            className="w-full rounded-novel border border-cream-deep bg-white px-3 py-2.5 text-ink text-center text-2xl tracking-[0.5em] focus:outline-none focus:ring-2 focus:ring-periwinkle"
            data-testid="onboarding-otp-input"
          />

          {otpError && (
            <p className="mt-3 text-sm text-red-600 bg-red-50 rounded-novel px-3 py-2 text-center" data-testid="onboarding-otp-error">
              {otpError}
            </p>
          )}

          <div className="mt-4 flex items-center justify-between text-sm">
            <button
              type="button"
              onClick={() => { setOtpStage(false); setOtpCode(""); setOtpError(null); }}
              className="font-display font-bold text-ink-soft underline-offset-2 hover:underline"
            >
              {t("onboarding.otp.editNumber")}
            </button>
            <button
              type="button"
              onClick={() => { if (resendIn <= 0 && !otpStart.isPending) otpStart.mutate({ phone }); }}
              disabled={resendIn > 0 || otpStart.isPending}
              className={["font-display font-bold underline-offset-2", resendIn > 0 || otpStart.isPending ? "text-ink-soft/50 cursor-not-allowed" : "text-periwinkle hover:underline"].join(" ")}
              data-testid="onboarding-otp-resend"
            >
              {resendIn > 0 ? t("onboarding.otp.resendIn", { s: resendIn }) : t("onboarding.otp.resend")}
            </button>
          </div>

          <div className="mt-6 flex justify-end">
            <button
              type="button"
              onClick={() => otpVerify.mutate({ code: otpCode.trim() })}
              disabled={!codeValid}
              className={["rounded-full px-7 py-3.5 font-display font-bold text-sm text-white transition-transform active:scale-95", !codeValid ? "opacity-50 cursor-not-allowed" : ""].join(" ")}
              style={{ background: "linear-gradient(120deg,#7c3aed,#a855f7 45%,#ec4899)", boxShadow: !codeValid ? "none" : "0 12px 26px -10px rgba(124,58,237,.7)" }}
              data-testid="onboarding-otp-verify"
            >
              {t("onboarding.otp.verify")}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Phase-1 consent gate: T&C (required) + marketing (optional), nothing else.
  // Shown before the quiz, and only when the signup bridge didn't already
  // carry the answers (Google sign-ups, cleared storage, another device).
  if (consentGate) {
    return (
      <div className="min-h-[100dvh] bg-cream flex items-center justify-center px-4 py-8">
        <OnboardingSignOutLink />
        <div className="w-full max-w-[480px]">
          <div className="text-center mb-6">
            <div className="flex justify-center mb-2"><Sparkle size={24} /></div>
            <h1 className="font-display font-extrabold text-2xl tracking-tight text-ink">
              {t("consent.signup.introTitle")}
            </h1>
            <p className="font-hand text-ink-soft mt-1">{t("consent.signup.stepBody")}</p>
          </div>

          <ConsentCheckboxes
            termsAccepted={termsAccepted}
            marketingOptIn={marketingOptIn}
            onTermsChange={setTermsAccepted}
            onMarketingChange={setMarketingOptIn}
          />

          <div className="mt-6 flex justify-end">
            <button
              type="button"
              onClick={() => setConsentGate(false)}
              disabled={!termsAccepted}
              className={["rounded-full px-7 py-3.5 font-display font-bold text-sm text-white transition-transform active:scale-95", !termsAccepted ? "opacity-50 cursor-not-allowed" : ""].join(" ")}
              style={{ background: "linear-gradient(120deg,#7c3aed,#a855f7 45%,#ec4899)", boxShadow: !termsAccepted ? "none" : "0 12px 26px -10px rgba(124,58,237,.7)" }}
              data-testid="consent-continue"
            >
              {t("onboarding.next")}
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (showConsent) {
    // phoneOnly may keep the stored number: an empty field means "use what we
    // have"; anything typed must be a valid number. Elsewhere the phone is
    // required (terms come pre-satisfied by the bridge or the gate).
    const finishDisabled = phoneOnly
      ? phone !== "" && !isValidPhone(phone)
      : !termsAccepted || !isValidPhone(phone);
    return (
      <div className="min-h-[100dvh] bg-cream flex items-center justify-center px-4 py-8">
        <OnboardingSignOutLink />
        <div className="w-full max-w-[480px]">
          {/* All scale steps complete — progress bar full */}
          <div className="flex gap-1.5 mb-2.5" role="progressbar" aria-valuemin={1} aria-valuemax={total} aria-valuenow={total} aria-label={t("onboarding.step", { current: total, total })}>
            {AXES.map((key) => (
              <span key={key} className="h-1.5 flex-1 rounded-full bg-periwinkle" />
            ))}
          </div>

          <div className="text-center mb-6">
            <div className="flex justify-center mb-2"><Sparkle size={24} /></div>
            <h1 className="font-display font-extrabold text-2xl tracking-tight text-ink">
              {t("consent.signup.stepTitle")}
            </h1>
            <p className="font-hand text-ink-soft mt-1">
              {consentOnly ? t("consent.signup.stepBody") : t("consent.signup.finalBody")}
            </p>
          </div>

          {/* Phone — MANDATORY (the experience is delivered over WhatsApp). */}
          <div className="mb-5">
            <label htmlFor="onboarding-phone" className="block font-display font-bold text-sm text-ink mb-1">
              {t("onboarding.phoneLabel")}
            </label>
            <input
              id="onboarding-phone"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              value={phone}
              onChange={(e) => {
                setPhone(e.target.value);
                if (phoneError) setPhoneError(null);
              }}
              placeholder={t("onboarding.phonePlaceholder")}
              className="w-full rounded-novel border border-cream-deep bg-white px-3 py-2.5 text-ink focus:outline-none focus:ring-2 focus:ring-periwinkle"
              required
              aria-invalid={phoneError != null}
              data-testid="onboarding-phone"
            />
            <p className="text-xs text-ink-soft font-hand mt-1">{t("onboarding.phoneHint")}</p>
            {phoneError && <p className="text-xs text-red-600 mt-1">{phoneError}</p>}
          </div>

          {/* The final step only captures the phone. Consent was answered in
              phase 1 (signup form or the pre-quiz gate) — except in re-consent
              mode, whose whole purpose is (re)capturing these rows. */}
          {consentOnly && (
            <ConsentCheckboxes
              termsAccepted={termsAccepted}
              marketingOptIn={marketingOptIn}
              onTermsChange={setTermsAccepted}
              onMarketingChange={setMarketingOptIn}
            />
          )}

          {mutation.isError && (
            <p className="mt-4 text-sm text-red-600 bg-red-50 rounded-novel px-3 py-2 text-center">
              {t("onboarding.error")}
            </p>
          )}

          <div className="mt-6 flex items-center justify-between">
            <button
              type="button"
              onClick={() => setShowConsent(false)}
              className={[
                "rounded-full px-6 py-3 font-display font-bold text-sm bg-white border border-cream-deep text-ink-soft transition-transform active:scale-95",
                // Re-consent and phone-only modes have no quiz pages to go back to.
                consentOnly || phoneOnly ? "opacity-0 pointer-events-none" : "",
              ].join(" ")}
            >
              {t("onboarding.back")}
            </button>
            <button
              type="button"
              onClick={submit}
              disabled={finishDisabled}
              className={["rounded-full px-7 py-3.5 font-display font-bold text-sm text-white transition-transform active:scale-95", finishDisabled ? "opacity-50 cursor-not-allowed" : ""].join(" ")}
              style={{ background: "linear-gradient(120deg,#7c3aed,#a855f7 45%,#ec4899)", boxShadow: finishDisabled ? "none" : "0 12px 26px -10px rgba(124,58,237,.7)" }}
              data-testid="onboarding-finish"
            >
              {t("onboarding.finish")}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh] bg-cream flex items-center justify-center px-4 py-8">
      <OnboardingSignOutLink />
      <div className="w-full max-w-[560px]">
        {/* progress */}
        <div className="flex gap-1.5 mb-2.5" role="progressbar" aria-valuemin={1} aria-valuemax={total} aria-valuenow={step + 1} aria-label={t("onboarding.step", { current: step + 1, total })}>
          {AXES.map((key, i) => (
            <span key={key} className={["h-1.5 flex-1 rounded-full transition-colors duration-300", i <= step ? "bg-periwinkle" : "bg-cream-deep"].join(" ")} />
          ))}
        </div>
        <p className="font-hand text-base text-ink-soft text-center mb-3">{t("onboarding.step", { current: step + 1, total })}</p>

        {/* question */}
        <div className="text-center mb-3">
          <div className="flex justify-center"><Sparkle size={18} /></div>
          <h1 className="font-display font-extrabold text-2xl sm:text-[26px] tracking-tight text-ink mt-1">{question}</h1>
        </div>

        {variant === "doodle" ? (
          <DoodleScale
            axisKey={axisKey}
            question={question}
            poleL={t(`onboarding.${axisKey}.poleL`)}
            poleR={t(`onboarding.${axisKey}.poleR`)}
            copy={t(`onboarding.${axisKey}.copy`, { returnObjects: true }) as string[]}
            value={values[axisKey] ?? 0}
            onChange={(v) => setValues((prev) => ({ ...prev, [axisKey]: v }))}
            reducedMotion={reducedMotion}
          />
        ) : (
          <GifScale
            axisKey={axisKey}
            question={question}
            poleL={t(`onboarding.${axisKey}.poleL`)}
            poleR={t(`onboarding.${axisKey}.poleR`)}
            copy={t(`onboarding.${axisKey}.copy`, { returnObjects: true }) as string[]}
            value={values[axisKey] ?? 0}
            onChange={(v) => setValues((prev) => ({ ...prev, [axisKey]: v }))}
            reducedMotion={reducedMotion}
            sceneSet={sceneSet}
          />
        )}

        {mutation.isError && (
          <p className="mt-4 text-sm text-red-600 bg-red-50 rounded-novel px-3 py-2 text-center">
            {t("onboarding.error")}
          </p>
        )}

        {/* nav — 2026-07-21: switched to the shared Button (outline/primary
            variants already token-matched for exactly this pair — see
            Button.tsx's "outline" doc comment).
            2026-07-22: Back is now ALWAYS rendered (disabled on step 0)
            instead of being conditionally absent — centering the lone Next
            button on step 0 fixed that step's lopsided look, but then made
            Next jump from center to the right edge for every later step,
            which read as its own inconsistency. Keeping both buttons in a
            fixed justify-between layout on every step means Next never
            moves, and Back reads as "not available yet" rather than as
            random layout shift. */}
        <div className="mt-6 flex items-center justify-between">
          <Button
            type="button"
            variant="outline"
            shape="pill"
            disabled={step === 0}
            onClick={() => setStep((s) => Math.max(0, s - 1))}
          >
            {t("onboarding.back")}
          </Button>
          <Button
            type="button"
            variant="primary"
            shape="pill"
            onClick={() => {
              if (isLast) {
                // Taste-redo ends at the last axis — no consent/phone screen.
                if (tasteRedo) {
                  redoMutation.mutate(buildQuiz().axes);
                } else {
                  setShowConsent(true);
                }
              } else {
                setStep((s) => Math.min(total - 1, s + 1));
              }
            }}
          >
            {t("onboarding.next")}
          </Button>
        </div>
      </div>
    </div>
  );
}
