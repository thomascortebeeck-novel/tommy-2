import React from "react";
import { Link, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Button } from "./Button";
import { focusRing } from "./styles";
import { SlotKindIcon, TicketIcon, ForkIcon, SparkIcon } from "./icons";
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
 * Mystery-safe: the card image with a kind badge (activity / restaurant /
 * theme-evening glyph), the taxon label, and light proof — venue count for
 * taxa, the activity+restaurant pairing (icons only) for theme evenings. No
 * price on taxon cards: the shopper picks their own budget in the funnel, a
 * category has no inherent price. Never a venue. The stretched link opens the
 * taxon page (/browse/<kind>/<slug>); the CTA parks { kind, value } in
 * localStorage and hands over to the booking flow — guests go through /signup
 * first (the intent survives, spec D2).
 */

export type DiscoveryCardProps =
  | { kind: "category" | "food_type"; taxon: TaxonSummary }
  | { kind: "theme"; preset: PresetSummary };

export function DiscoveryCard(props: DiscoveryCardProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { user } = useAuth();

  const kind: PendingIntentKind = props.kind;
  const slug = props.kind === "theme" ? props.preset.slug : props.taxon.slug;
  const title = props.kind === "theme" ? props.preset.name : taxonLabel(t, props.kind, slug);
  // Card art: the taxon/theme's own DB image first (generic stock / Novel
  // marketing — never a venue photo); themes fall back to the bundled
  // tag-keyed vibe art, taxa to the Mystery gradient below.
  const art =
    props.kind === "theme"
      ? (props.preset.imageUrl ?? artForThemeTags(props.preset.themeTags))
      : props.taxon.imageUrl;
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

      {/* Header visual — the taxon/theme card image (generic stock / Novel
          marketing, never a venue photo); Mystery gradient fallback for taxa. */}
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
        {/* Kind badge (top-left) — signals at a glance whether this is an
            activity, a restaurant, or a theme evening. Decorative and
            click-through, so the stretched card link stays the tap target. */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-2 left-2 inline-flex items-center gap-1 rounded-full bg-white/85 backdrop-blur-sm px-2 py-1 text-magenta-deep shadow-sm"
        >
          {props.kind === "theme" ? (
            <SparkIcon className="w-4 h-4" />
          ) : (
            <SlotKindIcon kind={slotKind} className="w-4 h-4" />
          )}
        </span>
      </div>

      {/* Title + brand-hand tagline. */}
      <div className="px-4 pt-3 space-y-0.5">
        <h3 className="font-display font-bold text-ink leading-tight line-clamp-2">{title}</h3>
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

      {/* Proof — venue count for taxa; the activity+restaurant pairing (icons
          only) for theme evenings. No price: the shopper sets their own budget
          in the funnel. Never a venue. */}
      <div className="px-4 pt-2 pb-3 mt-auto flex items-center gap-2 text-xs text-ink-soft">
        {props.kind === "theme" ? (
          <span className="flex items-center gap-1.5 text-ink">
            <span title={t("book.slotActivity")} className="inline-flex">
              <TicketIcon />
              <span className="sr-only">{t("book.slotActivity")}</span>
            </span>
            <span title={t("book.slotRestaurant")} className="inline-flex">
              <ForkIcon />
              <span className="sr-only">{t("book.slotRestaurant")}</span>
            </span>
          </span>
        ) : (
          <span className="font-semibold">{t("taxon.venues", { count: props.taxon.count })}</span>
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
