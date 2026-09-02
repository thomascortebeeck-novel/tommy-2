import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import { applyActionCode } from "firebase/auth";
import { auth } from "../lib/firebase";
import { api } from "../lib/api";
import { Button } from "../components/ui/Button";
import { ButtonLink } from "../components/ui/ButtonLink";

type State = "checking" | "success" | "expired";
type ResendState = "idle" | "sent" | "signedOut";

/**
 * NOVA-316: the landing page for the branded verification mail.
 *
 * Public on purpose — the user may click the link in a browser where they are
 * signed out, and an OnboardingGuard bounce would strand them before they ever
 * verify. applyActionCode works without a session; the DB sync is best-effort
 * and only runs when we do have one.
 */
export function VerifyEmailPage() {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const queryClient = useQueryClient();
  const [state, setState] = useState<State>("checking");
  const [resend, setResend] = useState<ResendState>("idle");

  useEffect(() => {
    const oobCode = params.get("oobCode");
    if (!oobCode || !auth) {
      setState("expired");
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        await applyActionCode(auth, oobCode);
        if (cancelled) return;
        // Force-refresh so anything reading the claim sees the new value; the
        // cached ID token would otherwise report false for up to an hour.
        try {
          await auth.currentUser?.getIdToken(true);
          await api.post("/me/email-verified", {});
          // OnboardingGuard caches ["me"] with a 5 min staleTime, so without
          // this the banner would linger after a successful verification.
          await queryClient.invalidateQueries({ queryKey: ["me"] });
        } catch {
          // Signed out in this browser, or the sync call failed: the Firebase
          // flip already happened, and GET /me re-syncs on their next visit.
        }
        if (!cancelled) setState("success");
      } catch {
        if (!cancelled) setState("expired");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [params, queryClient]);

  /**
   * NOVA-316 (final review Finding 2): ported from VerifyEmailBanner's resend()
   * — the fix there predates this page's copy, which was left behind reporting
   * "Sent" before the await even started and never resetting on failure.
   *
   * This page is PUBLIC (a mail-link landing page), so the likeliest failure
   * here specifically is a signed-out caller: 401. That gets its own state —
   * there is no session to resend on, so telling the user to sign in is more
   * honest than a dead "Sent" button.
   */
  async function handleResend() {
    try {
      await api.post("/me/resend-verification", {});
      setResend("sent");
    } catch (err) {
      if (err instanceof Error && /^API 401:/.test(err.message)) {
        setResend("signedOut");
      } else if (err instanceof Error && /^API 429:/.test(err.message)) {
        // A 429 means one genuinely was sent within the last 60s — "Sent" is
        // still true.
        setResend("sent");
      } else {
        // Nothing went out: reset to the un-sent state and let the user retry.
        setResend("idle");
      }
    }
  }

  return (
    <div className="flex min-h-[60vh] items-center justify-center px-4">
      <div
        className="w-full max-w-md rounded-novel border border-cream-deep bg-white px-6 py-8 text-center shadow-novel"
        data-testid={`verify-email-${state}`}
      >
        {state === "checking" && <p className="font-sans text-ink">{t("verifyEmailPage.checking")}</p>}

        {state === "success" && (
          <>
            <h1 className="font-display text-2xl text-ink">{t("verifyEmailPage.successTitle")}</h1>
            <p className="mt-3 font-sans text-sm text-ink-soft">{t("verifyEmailPage.successBody")}</p>
            <ButtonLink to="/home" variant="primary" size="lg" shape="pill" className="mt-6">
              {t("verifyEmailPage.continue")}
            </ButtonLink>
          </>
        )}

        {state === "expired" && (
          <>
            <h1 className="font-display text-2xl text-ink">{t("verifyEmailPage.expiredTitle")}</h1>
            <p className="mt-3 font-sans text-sm text-ink-soft">{t("verifyEmailPage.expiredBody")}</p>
            {resend === "signedOut" ? (
              // Public page, likeliest caller is signed out (401): there is no
              // session to resend on, so send them to sign in instead of
              // showing a dead "Sent" button for mail that never went out.
              <ButtonLink
                to="/signin"
                variant="primary"
                size="lg"
                shape="pill"
                className="mt-6"
                data-testid="verify-email-resend"
              >
                {t("verifyEmailPage.resendSignedOut")}
              </ButtonLink>
            ) : (
              <Button
                type="button"
                variant="primary"
                size="lg"
                shape="pill"
                onClick={handleResend}
                disabled={resend === "sent"}
                data-testid="verify-email-resend"
                className="mt-6"
              >
                {resend === "sent" ? t("verifyEmailPage.resent") : t("verifyEmailPage.resend")}
              </Button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
