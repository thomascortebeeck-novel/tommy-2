import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "../auth/AuthContext";
import { api } from "../lib/api";

interface MeResponse {
  emailVerified: boolean;
}

// How often to re-check while waiting on a verification that may have
// happened on another device (see the poll effect below for why).
const VERIFY_POLL_MS = 20_000;

/**
 * NOVA-316: "confirm your email" notice.
 *
 * Driven by GET /me's emailVerified, which mirrors Firebase. It previously read
 * a localStorage flag that SignInPage set unconditionally after signup — so it
 * promised an inbox even when the send had failed, and it cleared only on
 * dismiss, never on actual verification. It now reports a fact the server knows.
 *
 * Informational and non-blocking by design: nothing gates on verification.
 */
export function VerifyEmailBanner() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [dismissed, setDismissed] = useState(false);
  const [resent, setResent] = useState(false);

  // Same queryKey as OnboardingGuard so both share one cached /me fetch.
  // enabled: !!user keeps this a no-op for signed-out visitors.
  const { data, refetch } = useQuery<MeResponse>({
    queryKey: ["me"],
    queryFn: () => api.get<MeResponse>("/me"),
    enabled: !!user,
    staleTime: 5 * 60 * 1000,
    retry: false,
  });

  const stillUnverified = !!data && data.emailVerified === false;

  // 2026-07-22: verifying via the emailed link on a DIFFERENT device (phone
  // mail app while the session lives on desktop — the dominant path per the
  // NOVA-316 comment in routes/me.ts) never updates this tab on its own. GET
  // /me's reconciliation only fires once the ID token's emailVerified CLAIM
  // flips, and Firebase caches that claim for up to an hour — nothing in this
  // tab ever asks it to refresh early. Poll while unverified: reload() is a
  // cheap re-read of the account (no new token) and only once it reports
  // verified do we mint a fresh token and refetch /me, so the banner clears
  // itself without the user needing to reload the desktop tab.
  useEffect(() => {
    if (!user || !stillUnverified) return;
    const interval = setInterval(() => {
      void (async () => {
        try {
          await user.reload();
          if (user.emailVerified) {
            await user.getIdToken(true);
            await refetch();
          }
        } catch {
          // Transient network hiccup — the next tick retries.
        }
      })();
    }, VERIFY_POLL_MS);
    return () => clearInterval(interval);
  }, [user, stillUnverified, refetch]);

  if (dismissed) return null;
  // Signed-out visitors must never see this (2026-07-20 prod finding: after
  // sign-out the cached ["me"] data kept the banner alive on the public
  // landing). Belt: require a live session. Braces: App clears the react-query
  // cache on sign-out (SignOutCacheReset).
  if (!user) return null;
  if (!data || data.emailVerified !== false) return null;

  async function resend() {
    try {
      await api.post("/me/resend-verification", {});
      setResent(true);
    } catch (err) {
      // A 429 means one genuinely was sent within the last 60s — "Sent" is still
      // true. Any other failure means nothing went out, so don't claim it did:
      // reset to the un-sent state and let the user retry.
      if (err instanceof Error && /^API 429:/.test(err.message)) {
        setResent(true);
      } else {
        setResent(false);
      }
    }
  }

  return (
    <div role="status" className="flex justify-center px-3 pt-3" data-testid="verify-email-banner">
      <div className="flex w-full max-w-2xl items-start gap-3 rounded-novel border border-cream-deep bg-white px-4 py-3 shadow-novel">
        <span className="mt-0.5 flex-shrink-0 text-lg" aria-hidden="true">
          ✉️
        </span>
        <p className="flex-1 text-sm font-sans text-ink">{t("verifyEmail.body")}</p>
        <button
          type="button"
          onClick={resend}
          disabled={resent}
          data-testid="verify-email-resend"
          className="flex-shrink-0 rounded-novel px-2 text-sm font-semibold text-periwinkle underline transition hover:text-ink disabled:opacity-60"
        >
          {resent ? t("verifyEmail.resent") : t("verifyEmail.resend")}
        </button>
        <button
          type="button"
          onClick={() => setDismissed(true)}
          aria-label={t("verifyEmail.dismiss")}
          data-testid="verify-email-dismiss"
          className="flex-shrink-0 rounded-novel px-1 text-ink-soft transition hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-magenta"
        >
          <span aria-hidden="true">×</span>
        </button>
      </div>
    </div>
  );
}
