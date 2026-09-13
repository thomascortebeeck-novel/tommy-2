import React from "react";
import { useTranslation, Trans } from "react-i18next";

interface Props {
  termsAccepted: boolean;
  marketingOptIn: boolean;
  onTermsChange: (v: boolean) => void;
  onMarketingChange: (v: boolean) => void;
  /**
   * Advertising opt-in (marketing-attribution-gtm). Optional: the row only
   * renders when BOTH `advertisingOptIn` and `onAdvertisingChange` are supplied
   * (onboarding), so the signup surface stays unchanged.
   */
  advertisingOptIn?: boolean;
  onAdvertisingChange?: (v: boolean) => void;
  /** Omit the "required" label hint when space is tight. */
  compact?: boolean;
}

const accent = { accentColor: "var(--novel-magenta)" } as React.CSSProperties;

/**
 * Reusable consent checkboxes: required T&C + optional marketing opt-in.
 * Used in SignInPage (signup mode) and OnboardingPage (final step).
 * Styling follows the Mystery system; motion-independent (no animation).
 */
export function ConsentCheckboxes({
  termsAccepted,
  marketingOptIn,
  onTermsChange,
  onMarketingChange,
  advertisingOptIn,
  onAdvertisingChange,
  compact,
}: Props) {
  const { t } = useTranslation();

  const rowClass =
    "flex items-start gap-3 rounded-novel border border-cream-deep bg-white/70 px-3 py-2.5";

  return (
    <div className="space-y-2.5" data-testid="consent-checkboxes">
      {/* Required: Terms & Conditions */}
      <div className={rowClass}>
        <input
          id="consent-terms"
          data-testid="consent-terms"
          type="checkbox"
          checked={termsAccepted}
          onChange={(e) => onTermsChange(e.target.checked)}
          className="mt-0.5 h-4.5 w-4.5 shrink-0 cursor-pointer"
          style={accent}
          aria-required="true"
          aria-describedby="consent-terms-hint"
        />
        <span>
          <label
            htmlFor="consent-terms"
            className="block text-sm font-medium text-ink cursor-pointer"
          >
            <Trans i18nKey="consent.signup.termsLabel">
              I have read and agree to the{" "}
              <a
                href="/terms"
                target="_blank"
                rel="noopener noreferrer"
                className="text-magenta underline hover:text-periwinkle transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-magenta rounded-novel"
                onClick={(e) => e.stopPropagation()}
              >
                Terms &amp; Conditions
              </a>
            </Trans>
            {!compact && (
              <span className="ml-1 text-xs text-magenta font-hand">
                {t("consent.signup.required")}
              </span>
            )}
          </label>
          {!termsAccepted && (
            <span id="consent-terms-hint" className="block text-xs text-ink-soft mt-0.5">
              {t("consent.signup.termsHint")}
            </span>
          )}
          {termsAccepted && <span id="consent-terms-hint" className="sr-only" />}
        </span>
      </div>

      {/* Optional: Marketing opt-in */}
      <div className={rowClass}>
        <input
          id="consent-marketing"
          type="checkbox"
          checked={marketingOptIn}
          onChange={(e) => onMarketingChange(e.target.checked)}
          className="mt-0.5 h-4.5 w-4.5 shrink-0 cursor-pointer"
          style={accent}
        />
        <span>
          <label
            htmlFor="consent-marketing"
            className="block text-sm font-medium text-ink cursor-pointer"
          >
            {t("consent.signup.marketingLabel")}
            {!compact && (
              <span className="ml-1 text-xs text-ink-soft font-hand">
                {t("consent.signup.optional")}
              </span>
            )}
          </label>
          <span className="block text-xs text-ink-soft mt-0.5">
            {t("consent.signup.marketingHint")}
          </span>
        </span>
      </div>

      {/* Optional: Advertising opt-in (marketing-attribution-gtm). Only rendered
          when the caller wires it (onboarding), keeping the signup surface as-is. */}
      {onAdvertisingChange && (
        <div className={rowClass}>
          <input
            id="consent-advertising"
            data-testid="consent-advertising"
            type="checkbox"
            checked={advertisingOptIn ?? false}
            onChange={(e) => onAdvertisingChange(e.target.checked)}
            className="mt-0.5 h-4.5 w-4.5 shrink-0 cursor-pointer"
            style={accent}
          />
          <span>
            <label
              htmlFor="consent-advertising"
              className="block text-sm font-medium text-ink cursor-pointer"
            >
              {t("consent.signup.advertisingLabel")}
              {!compact && (
                <span className="ml-1 text-xs text-ink-soft font-hand">
                  {t("consent.signup.optional")}
                </span>
              )}
            </label>
            <span className="block text-xs text-ink-soft mt-0.5">
              {t("consent.signup.advertisingHint")}
            </span>
          </span>
        </div>
      )}
    </div>
  );
}
