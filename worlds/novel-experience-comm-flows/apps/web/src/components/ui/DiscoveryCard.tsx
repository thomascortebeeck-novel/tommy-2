import React from "react";
import { Link, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Button } from "./Button";
import { focusRing } from "./styles";
import { SlotKindIcon, TicketIcon, ForkIcon } from "./icons";
import { artForThemeTags } from "../../lib/themeArt";
import { taxonLabel } from "../../lib/taxonLabel";
import { setPendingIntent, type PendingIntentKind } from "../../lib/pendingIntent";
import { useAuth } from "../../auth/AuthContext";
import type { TaxonSummary, PresetSummary } from "../../lib/discovery";

/**
 * THE discovery card (operator 2026-07-08: one reusable card for every
 * bookable taxon, identical across the whole app). Renders all three booking
 * vocabularies with the same size and layout:
 *   - kind "category"  — an activity category (adventure, art, …)
 *   - kind "food_type" — a restaurant food type (italian, japanese, …)
 *   - kind "theme"     — a themed_experiences PRESET (curated pairing)
 * Used by the Home lanes, the landing "Tonight" lanes and the Browse sections.
 *
 * Mystery-safe: art or a slot-kind glyph, the taxon label, aggregate proof
 * (venue count + price spread — presets show "activity + restaurant" instead);
 * never a venue. The stretched link opens the taxon page (/browse/<kind>/<slug>);
 * the CTA parks { kind, value } in localStorage and hands over to the booking
 * flow — guests go through /signup first (the intent survives, spec D2).
 */

export type DiscoveryCardProps =
  | { kind: "category" | "food_type"; taxon: TaxonSummary }
  | { kind: "theme"; preset: PresetSummary };

const tier = (n: number) => "€".repeat(Math.max(1, Math.min(5, n)));

/** "€€" for a single tier, "€€–€€€€" for a spread. */
function priceRange(minTier: number, maxTier: number): string {
  return minTier === maxTier ? tier(minTier) : `${tier(minTier)}–${tier(maxTier)}`;
}

export function DiscoveryCard(props: DiscoveryCardProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { user } = useAuth();

  const kind: PendingIntentKind = props.kind;
  const slug = props.kind === "theme" ? props.preset.slug : props.taxon.slug;
  const title = props.kind === "theme" ? props.preset.name : taxonLabel(t, props.kind, slug);
  const art = props.kind === "theme" ? artForThemeTags(props.preset.themeTags) : undefined;
  const slotKind = props.kind === "food_type" ? "restaurant" : "activity";
  const href = `/browse/${kind}/${slug}`;

  function handleBook() {
    setPendingIntent({ kind, value: slug });
    // Guest → signup funnel (the intent survives in localStorage, spec D2);
    // logged-in user → straight to the booking flow, pick prefilled.
    navigate(user ? "/book" : "/signup");
  }

  return (
    <div
      data-testid="discovery-card"
      data-kind={kind}
      data-slug={slug}
      className={[
        "relative flex flex-col flex-none w-56 bg-white rounded-novel-lg overflow-hidden",
        "shadow-novel",
        "motion-safe:hover:-translate-y-1 motion-safe:hover:shadow-novel-lift",
        "transition-[transform,box-shadow] duration-200",
        "snap-start",
      ].join(" ")}
    >
      {/* Stretched-link overlay to the taxon page — the book CTA is layered
          above it (relative z-10) so it stays its own tap target. */}
      <Link
        to={href}
        aria-label={t("taxon.explore", { label: title })}
        data-testid="discovery-card-link"
        data-kind={kind}
        data-slug={slug}
        className={`absolute inset-0 z-0 rounded-novel-lg ${focusRing}`}
      />

      {/* Header visual — authored vibe art for presets (never a venue photo);
          the shared slot-kind glyph on the Mystery gradient for taxa. */}
      <div className="relative h-28 bg-cream-deep overflow-hidden">
        {art ? (
          <img
            src={art}
            alt=""
            loading="lazy"
            aria-hidden="true"
            className="absolute inset-0 w-full h-full object-cover"
          />
        ) : (
          <div
            aria-hidden="true"
            className="absolute inset-0 flex items-center justify-center text-white"
            style={{ background: "linear-gradient(120deg,#7c3aed,#a855f7 55%,#ec4899)" }}
          >
            <SlotKindIcon kind={slotKind} className="w-9 h-9" />
          </div>
        )}
      </div>

      {/* Title + brand-hand tagline. */}
      <div className="px-4 pt-3 space-y-0.5">
        <h3 className="font-display font-bold text-ink leading-tight">{title}</h3>
        <p className="font-hand text-sm text-ink-soft leading-snug">
          {t(
            props.kind === "theme"
              ? "taxon.presetTagline"
              : props.kind === "category"
                ? "taxon.categoryTagline"
                : "taxon.cuisineTagline"
          )}
        </p>
      </div>

      {/* Aggregate proof — count + price spread for taxa; the always-true
          pairing for presets. Never a venue. */}
      <div className="px-4 pt-2 pb-3 mt-auto flex items-center gap-2 text-xs text-ink-soft">
        {props.kind === "theme" ? (
          <>
            <span className="font-semibold">{t("taxon.presetIncludes")}</span>
            <span className="flex items-center gap-1.5 ml-auto">
              <span title={t("book.slotActivity")} className="inline-flex">
                <TicketIcon />
                <span className="sr-only">{t("book.slotActivity")}</span>
              </span>
              <span title={t("book.slotRestaurant")} className="inline-flex">
                <ForkIcon />
                <span className="sr-only">{t("book.slotRestaurant")}</span>
              </span>
            </span>
          </>
        ) : (
          <>
            <span className="font-semibold">{t("taxon.venues", { count: props.taxon.count })}</span>
            <span className="ml-auto whitespace-nowrap rounded-novel-pill bg-cream-deep px-2 py-0.5 font-semibold text-ink">
              {priceRange(props.taxon.minTier, props.taxon.maxTier)}
            </span>
          </>
        )}
      </div>

      {/* Divider */}
      <div className="mx-4 border-t border-cream-deep" aria-hidden="true" />

      {/* CTA — parks the pick, booking flow arrives prefilled. */}
      <div className="p-4 pt-3">
        <Button
          variant="primary"
          size="sm"
          onClick={handleBook}
          data-testid="discovery-card-book"
          className="w-full relative z-10"
        >
          {t("experienceCard.book")}
        </Button>
      </div>
    </div>
  );
}
