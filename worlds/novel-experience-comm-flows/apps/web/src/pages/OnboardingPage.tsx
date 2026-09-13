import React, { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../lib/api";
import { Sparkle } from "../components/ui/Sparkle";
import { DoodleScale } from "../components/onboarding/DoodleScale";
import { GifScale } from "../components/onboarding/GifScale";
import type { DoodleAxisKey } from "../components/onboarding/doodleScenes";
import { ConsentCheckboxes } from "../components/ui/ConsentCheckboxes";
import { consumePendingIntentTarget } from "../lib/pendingIntent";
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

interface MeResponse {
  tasteProfileDone: boolean;
  termsAccepted: boolean;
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
  // A/B comparison prototype (spec §8): ?variant=gif swaps the crayon-doodle
  // stage for iconic GIFs (GifScale). Doodles remain the default.
  const ScaleComponent = searchParams.get("variant") === "gif" ? GifScale : DoodleScale;
  const locale = (i18n.language === "nl" ? "nl" : "en") as "nl" | "en";

  // Re-consent mode (?step=consent): legacy accounts whose taste profile is
  // done but whose terms_accepted_at is NULL (they predate the consent step and
  // would 403 on every booking). The quiz pages are skipped and — critically —
  // POST /quiz is NOT sent, so their real taste axes are never overwritten
  // with this page's neutral defaults.
  const consentOnly = searchParams.get("step") === "consent";

  const [step, setStep] = useState(0);
  const [values, setValues] = useState<Record<string, number>>(
    () => Object.fromEntries(AXES.map((key) => [key, 0])),
  );
  const [showConsent, setShowConsent] = useState(consentOnly);
  const [phone, setPhone] = useState("");
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [marketingOptIn, setMarketingOptIn] = useState(() => {
    try {
      const pending = localStorage.getItem(CONSENT_PENDING_KEY);
      if (pending) return (JSON.parse(pending) as { marketingOptIn?: boolean }).marketingOptIn ?? false;
    } catch {
      // ignore
    }
    return false;
  });
  const [advertisingOptIn, setAdvertisingOptIn] = useState(false);

  useEffect(() => {
    void telemetry.emit({ eventType: "quiz_started", locale, props: { surface: "onboarding" } });
  }, []); // mount-only

  const mutation = useMutation({
    mutationFn: async (payload: {
      quiz: QuizSubmission;
      marketingOptIn: boolean;
      advertisingOptIn: boolean;
      phone: string;
    }) => {
      // Phone is mandatory (WhatsApp delivery) — save it first; a 422 here surfaces as an error.
      await api.patch("/me/phone", { phone: payload.phone });
      // Re-consent mode never re-submits the quiz (the user's axes already exist).
      if (!consentOnly) await api.post("/quiz", payload.quiz);
      // Commit consent after quiz (user row guaranteed to exist from OnboardingGuard → GET /me).
      // J8 bug fix: this is the ONE place the funnel records T&C acceptance, and
      // the API's POST /me/consent (NOVA-3867) is what stamps terms_accepted_at —
      // the PATCH variant only updates marketing/channel prefs, leaving the user
      // unable to book (403 terms_not_accepted). The user cannot reach this step
      // without checking the T&C box, so termsAccepted is always true here.
      // Fire-and-forget: a failure here should not block onboarding completion.
      await api
        .post("/me/consent", {
          termsAccepted: true,
          marketingOptIn: payload.marketingOptIn,
          advertisingOptIn: payload.advertisingOptIn,
        })
        .catch((err: unknown) => console.error("consent post failed", err));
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

  const total = AXES.length;
  const isLast = step === total - 1;
  const axisKey = AXES[step]!;
  const question = t(`onboarding.${axisKey}.q`);

  function submit() {
    if (!isValidPhone(phone)) {
      setPhoneError(t("onboarding.phoneInvalid"));
      return;
    }
    setPhoneError(null);
    mutation.mutate({
      phone,
      quiz: {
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
      },
      marketingOptIn,
      advertisingOptIn,
    });
  }

  if (mutation.isPending) {
    return (
      <div className="min-h-[100dvh] flex flex-col items-center justify-center gap-5 px-4 text-center bg-cream">
        <div className="flex h-20 w-20 items-center justify-center rounded-full bg-novel-01 shadow-novel-lift animate-pulse">
          <Sparkle size={34} color="white" />
        </div>
        <p className="font-hand text-xl text-ink-soft">{t("onboarding.reading")}</p>
      </div>
    );
  }

  if (showConsent) {
    return (
      <div className="min-h-[100dvh] bg-cream flex items-center justify-center px-4 py-8">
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
            <p className="font-hand text-ink-soft mt-1">{t("consent.signup.stepBody")}</p>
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

          <ConsentCheckboxes
            termsAccepted={termsAccepted}
            marketingOptIn={marketingOptIn}
            onTermsChange={setTermsAccepted}
            onMarketingChange={setMarketingOptIn}
            advertisingOptIn={advertisingOptIn}
            onAdvertisingChange={setAdvertisingOptIn}
          />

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
                // Re-consent mode has no quiz pages to go back to.
                consentOnly ? "opacity-0 pointer-events-none" : "",
              ].join(" ")}
            >
              {t("onboarding.back")}
            </button>
            <button
              type="button"
              onClick={submit}
              disabled={!termsAccepted || !isValidPhone(phone)}
              className={["rounded-full px-7 py-3.5 font-display font-bold text-sm text-white transition-transform active:scale-95", !termsAccepted || !isValidPhone(phone) ? "opacity-50 cursor-not-allowed" : ""].join(" ")}
              style={{ background: "linear-gradient(120deg,#7c3aed,#a855f7 45%,#ec4899)", boxShadow: !termsAccepted || !isValidPhone(phone) ? "none" : "0 12px 26px -10px rgba(124,58,237,.7)" }}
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

        <ScaleComponent
          axisKey={axisKey}
          question={question}
          poleL={t(`onboarding.${axisKey}.poleL`)}
          poleR={t(`onboarding.${axisKey}.poleR`)}
          copy={t(`onboarding.${axisKey}.copy`, { returnObjects: true }) as string[]}
          value={values[axisKey] ?? 0}
          onChange={(v) => setValues((prev) => ({ ...prev, [axisKey]: v }))}
          reducedMotion={reducedMotion}
        />

        {mutation.isError && (
          <p className="mt-4 text-sm text-red-600 bg-red-50 rounded-novel px-3 py-2 text-center">
            {t("onboarding.error")}
          </p>
        )}

        {/* nav */}
        <div className="mt-6 flex items-center justify-between">
          <button
            type="button"
            onClick={() => setStep((s) => Math.max(0, s - 1))}
            disabled={step === 0}
            className={["rounded-full px-6 py-3 font-display font-bold text-sm bg-white border border-cream-deep text-ink-soft transition-transform active:scale-95", step === 0 ? "opacity-0 pointer-events-none" : ""].join(" ")}
          >
            {t("onboarding.back")}
          </button>
          <button
            type="button"
            onClick={() => {
              if (isLast) {
                setShowConsent(true);
              } else {
                setStep((s) => Math.min(total - 1, s + 1));
              }
            }}
            className="rounded-full px-7 py-3.5 font-display font-bold text-sm text-white transition-transform active:scale-95"
            style={{ background: "linear-gradient(120deg,#7c3aed,#a855f7 45%,#ec4899)", boxShadow: "0 12px 26px -10px rgba(124,58,237,.7)" }}
          >
            {t("onboarding.next")}
          </button>
        </div>
      </div>
    </div>
  );
}
