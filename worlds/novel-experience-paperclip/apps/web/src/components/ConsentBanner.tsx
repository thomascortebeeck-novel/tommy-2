import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useConsent } from "../lib/hooks/useConsent";
import { acceptAll, rejectNonEssential, setConsent } from "../lib/consent";
import { Button } from "./ui/Button";
import { Card } from "./ui/Card";

/**
 * GDPR / ePrivacy cookie-consent banner (NOVA-269).
 *
 * Shows until the visitor makes an explicit choice. Two one-tap paths ("accept all"
 * / "only essentials") plus a granular "let me choose" panel with a necessary
 * (locked-on), an analytics (opt-in), and an advertising (opt-in) toggle. The choice
 * flows into the shared consent store, which gates the analytics util and the GTM
 * load / hashed-id purchase push — so nothing fires before opt-in.
 * Styled to the Mystery system via Card/Button primitives + brand tokens; copy is
 * driven by i18n (NL/EN) per the voice guide.
 */
export function ConsentBanner() {
  const { t } = useTranslation();
  const consent = useConsent();
  const [managing, setManaging] = useState(false);
  const [analytics, setAnalytics] = useState(false);
  const [advertising, setAdvertising] = useState(false);

  // Once a choice exists, the banner stays out of the way for good (until policy bump).
  if (consent.decided) return null;

  const toggleRow =
    "flex items-start gap-3 rounded-novel border border-cream-deep bg-cream p-3";
  const checkbox = "mt-0.5 h-5 w-5 shrink-0";
  // Accessible name comes from the <label htmlFor>; the body is wired via
  // aria-describedby so it enriches rather than replaces the name (no axe mismatch).
  const accent = { accentColor: "var(--novel-magenta)" } as React.CSSProperties;

  return (
    <div
      role="region"
      aria-label={t("consent.title")}
      className="fixed inset-x-0 bottom-0 z-50 flex justify-center p-3 sm:p-4"
    >
      <Card
        variant="plain"
        padding="md"
        className="w-full max-w-2xl border border-cream-deep"
      >
        <h2 className="font-marker text-lg text-ink">{t("consent.title")}</h2>
        <p className="mt-2 text-sm text-ink-soft">{t("consent.body")}</p>

        {managing && (
          <div className="mt-4 space-y-3">
            <div className={toggleRow}>
              <input
                id="consent-necessary"
                type="checkbox"
                checked
                readOnly
                disabled
                className={checkbox}
                style={accent}
                aria-describedby="consent-necessary-desc"
              />
              <span>
                <label
                  htmlFor="consent-necessary"
                  className="block text-sm font-semibold text-ink"
                >
                  {t("consent.necessaryLabel")}
                </label>
                <span id="consent-necessary-desc" className="block text-xs text-ink-soft">
                  {t("consent.necessaryBody")}
                </span>
              </span>
            </div>

            <div className={toggleRow}>
              <input
                id="consent-analytics"
                type="checkbox"
                checked={analytics}
                onChange={(e) => setAnalytics(e.target.checked)}
                className={checkbox}
                style={accent}
                aria-describedby="consent-analytics-desc"
              />
              <span>
                <label
                  htmlFor="consent-analytics"
                  className="block text-sm font-semibold text-ink"
                >
                  {t("consent.analyticsLabel")}
                </label>
                <span id="consent-analytics-desc" className="block text-xs text-ink-soft">
                  {t("consent.analyticsBody")}
                </span>
              </span>
            </div>

            <div className={toggleRow}>
              <input
                id="consent-advertising"
                type="checkbox"
                checked={advertising}
                onChange={(e) => setAdvertising(e.target.checked)}
                className={checkbox}
                style={accent}
                aria-describedby="consent-advertising-desc"
              />
              <span>
                <label
                  htmlFor="consent-advertising"
                  className="block text-sm font-semibold text-ink"
                >
                  {t("consent.advertising.label")}
                </label>
                <span id="consent-advertising-desc" className="block text-xs text-ink-soft">
                  {t("consent.advertising.body")}
                </span>
              </span>
            </div>
          </div>
        )}

        <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:justify-end">
          {managing ? (
            <Button
              variant="primary"
              shape="pill"
              size="sm"
              onClick={() => setConsent(analytics, advertising)}
            >
              {t("consent.save")}
            </Button>
          ) : (
            <>
              <Button
                variant="outline"
                shape="pill"
                size="sm"
                onClick={() => setManaging(true)}
              >
                {t("consent.manage")}
              </Button>
              <Button
                variant="outline"
                shape="pill"
                size="sm"
                onClick={() => rejectNonEssential()}
              >
                {t("consent.reject")}
              </Button>
              <Button
                variant="primary"
                shape="pill"
                size="sm"
                onClick={() => acceptAll()}
              >
                {t("consent.acceptAll")}
              </Button>
            </>
          )}
        </div>
      </Card>
    </div>
  );
}
