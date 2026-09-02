import React from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { SERVICE_FEE_EUR } from "@novel/shared";

/**
 * PricingCards — the landing "honest about price" section (replaces the old
 * "What's included" two-tile panel). Composition follows the 21st.dev
 * "Creative Pricing" reference (educlopez/pricing-blocks): three cards, side
 * cards tilted ∓6°, the popular middle card floated + scaled with a bobbing
 * badge — re-implemented CSS-native (no motion library, repo canon) and in
 * brand colors instead of the reference's dark neon.
 *
 * Fees come from SERVICE_FEE_EUR (@novel/shared — PRD §15.8 locked constants)
 * so the landing page can never drift from what Stripe actually charges.
 * Mystery-safe: cards sell the *formula* (occasion types), never a venue.
 */

type TierKey = keyof typeof SERVICE_FEE_EUR;

const TIERS: Array<{ key: TierKey; popular?: boolean; tilt?: string }> = [
  { key: "single", tilt: "md:-rotate-6" },
  { key: "multi", popular: true },
  { key: "themed", tilt: "md:rotate-6" },
];

export function PricingCards() {
  const { t, i18n } = useTranslation();
  const fmt = new Intl.NumberFormat(i18n.language === "nl" ? "nl-BE" : "en-GB", {
    style: "currency",
    currency: "EUR",
  });

  return (
    <div className="flex flex-col items-center">
      <div className="flex w-full flex-col items-center justify-center gap-8 md:flex-row md:items-stretch md:gap-6 md:pt-6">
        {TIERS.map((tier, i) => {
          const features = t(`landing.pricing.${tier.key}.features`, {
            returnObjects: true,
          }) as string[];
          const price = fmt.format(SERVICE_FEE_EUR[tier.key]);

          if (tier.popular) {
            return (
              <div
                key={tier.key}
                data-testid={`pricing-${tier.key}`}
                className="relative z-20 w-80 max-w-full rounded-novel-panel border-4 border-white/60 px-9 py-11 text-white shadow-novel-long transition-transform duration-300 md:-translate-y-4 md:scale-110 motion-safe:hover:scale-105 md:motion-safe:hover:scale-[1.13]"
                style={{ background: "linear-gradient(150deg,#7c3aed,#a855f7 45%,#ec4899)" }}
              >
                <span className="novel-badge-bob absolute -top-4 left-1/2 whitespace-nowrap rounded-novel-pill bg-white px-4 py-1 font-display text-xs font-extrabold uppercase tracking-wide text-magenta-deep shadow-novel">
                  {t("landing.pricing.badge")}
                </span>
                <p className="font-marker text-2xl">{t(`landing.pricing.${tier.key}.name`)}</p>
                <p className="mt-2 font-display text-5xl font-extrabold">
                  {price}
                  <span className="ml-1.5 font-hand text-lg font-normal text-white/85">
                    {t("landing.pricing.perEvening")}
                  </span>
                </p>
                <ul className="mb-8 mt-5 space-y-2.5 text-left">
                  {features.map((f) => (
                    <li key={f} className="flex gap-2 text-[15px] leading-snug">
                      <span aria-hidden="true" className="font-bold">
                        ✓
                      </span>
                      {f}
                    </li>
                  ))}
                </ul>
                <Link
                  to="/signup"
                  className="block w-full rounded-novel-pill bg-white py-3 text-center font-display text-sm font-bold text-magenta-deep transition-transform hover:bg-cream active:scale-95"
                >
                  {t("landing.pricing.cta")}
                </Link>
              </div>
            );
          }

          return (
            <div
              key={tier.key}
              data-testid={`pricing-${tier.key}`}
              className={[
                "relative z-10 w-72 max-w-full rounded-novel-lg border-2 border-cream-deep bg-white px-8 py-9 shadow-novel-long transition-transform duration-300 motion-safe:hover:scale-105 motion-safe:hover:rotate-0",
                tier.tilt ?? "",
              ].join(" ")}
              style={{ transitionDelay: `${i * 40}ms` }}
            >
              <p className="font-marker text-xl text-ink">{t(`landing.pricing.${tier.key}.name`)}</p>
              <p className="mt-2 font-display text-4xl font-extrabold text-ink">
                {price}
                <span className="ml-1.5 font-hand text-base font-normal text-ink-soft">
                  {t("landing.pricing.perEvening")}
                </span>
              </p>
              <ul className="mb-8 mt-5 space-y-2.5 text-left">
                {features.map((f) => (
                  <li key={f} className="flex gap-2 text-sm leading-snug text-ink-soft">
                    <span aria-hidden="true" className="font-bold text-magenta-deep">
                      ✓
                    </span>
                    {f}
                  </li>
                ))}
              </ul>
              <Link
                to="/signup"
                className="block w-full rounded-novel-pill border-2 border-ink py-2.5 text-center font-display text-sm font-bold text-ink transition-colors hover:bg-ink hover:text-white active:scale-95"
              >
                {t("landing.pricing.cta")}
              </Link>
            </div>
          );
        })}
      </div>
      <p className="mt-10 text-center font-hand text-lg text-ink-soft">
        {t("landing.pricing.guarantee")}
      </p>
    </div>
  );
}
