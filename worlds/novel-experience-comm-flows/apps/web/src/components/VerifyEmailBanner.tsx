import React, { useState } from "react";
import { useTranslation } from "react-i18next";

/**
 * J2 (spec D3): post-signup "check your inbox" notice.
 *
 * SignInPage sets a localStorage flag right after a successful email/password
 * sign-up (Firebase sends the verification email from AuthContext.signUp); this
 * banner renders wherever the redirect lands (onboarding, home, booking flow)
 * until the user dismisses it. Strictly informational and non-blocking: the
 * journey continues whether or not the email is ever verified. Storage reads
 * and writes are try/catch-guarded, so a blocked localStorage degrades to
 * "no banner", never a crash.
 */

export const VERIFY_EMAIL_NOTICE_KEY = "novel.verifyEmailNotice";

/** Flag the banner for the next screens (called by SignInPage after sign-up). */
export function setVerifyEmailNotice(): void {
  try {
    localStorage.setItem(VERIFY_EMAIL_NOTICE_KEY, "1");
  } catch {
    /* private mode / blocked storage: the user simply gets no reminder banner */
  }
}

function clearVerifyEmailNotice(): void {
  try {
    localStorage.removeItem(VERIFY_EMAIL_NOTICE_KEY);
  } catch {
    /* nothing persisted anyway */
  }
}

export function VerifyEmailBanner() {
  const { t } = useTranslation();
  const [visible, setVisible] = useState(() => {
    try {
      return localStorage.getItem(VERIFY_EMAIL_NOTICE_KEY) === "1";
    } catch {
      return false;
    }
  });

  if (!visible) return null;

  function dismiss() {
    clearVerifyEmailNotice();
    setVisible(false);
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
          onClick={dismiss}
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
