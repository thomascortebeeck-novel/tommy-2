import React, { useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { api } from "../lib/api";
import { notifyCritical } from "../lib/notify";
import { useSeo } from "../components/Seo";
import { DiscoveryCard } from "../components/ui/DiscoveryCard";
import { TicketIcon, ForkIcon, SparkIcon } from "../components/ui/icons";
import { BrowsePageSkeleton } from "../components/ui/BrowsePageSkeleton";
import { EmptyState } from "../components/ui/EmptyState";
import { QueryError } from "../components/ui/QueryError";
import { Chip } from "../components/ui/Chip";
import { Lane } from "../components/ui/Lane";
import {
  aggregateDiscovery,
  type DiscoverySourceRow,
  type DiscoveryTaxonomyImages,
  type TaxonSummary,
} from "../lib/discovery";

/** Entity-kind filter (operator 2026-07-22) — replaces the occasion filter,
 *  which is ARCHIVED with its i18n keys (occasions may return once
 *  occasion-aware comm flows exist). Client-side: it narrows which lanes show. */
type KindFilter = "" | "activity" | "restaurant" | "theme";

/** A card in a MIXED lane (Populair) — taxon summaries tagged by card kind. */
interface MixedItem {
  cardKind: "category" | "food_type";
  taxon: TaxonSummary;
}

export function BrowsePage() {
  const { t } = useTranslation();
  useSeo("browse");
  const [filterKind, setFilterKind] = useState<KindFilter>("");

  const kindOptions: Array<{ value: Exclude<KindFilter, "">; label: string; icon: React.ReactNode }> = [
    { value: "activity", label: t("browse.typeActivities"), icon: <TicketIcon className="w-4 h-4" /> },
    { value: "restaurant", label: t("browse.typeRestaurants"), icon: <ForkIcon className="w-4 h-4" /> },
    { value: "theme", label: t("browse.typeThemes"), icon: <SparkIcon className="w-4 h-4" /> },
  ];

  const { data, isLoading, isError, refetch } = useQuery<{
    results: DiscoverySourceRow[];
    taxonomy?: DiscoveryTaxonomyImages;
  }>({
    queryKey: ["experiences"],
    queryFn: () => {
      const params = new URLSearchParams();
      // Aggregate over the whole catalog page (API max), not the default 50 —
      // otherwise a venue-heavy catalog starves the later sections.
      params.set("limit", "200");
      return api.get<{ results: DiscoverySourceRow[]; taxonomy?: DiscoveryTaxonomyImages }>(
        `/browse?${params}`
      );
    },
  });
  // Discovery mirrors the BOOKING vocabularies (operator 2026-07-08): theme
  // presets, activity categories, restaurant food types. The aggregation
  // follows the active filters, so a taxon with no matching venues drops out.
  const discovery = aggregateDiscovery(data?.results ?? [], data?.taxonomy);
  const isEmpty =
    discovery.presets.length === 0 &&
    discovery.categories.length === 0 &&
    discovery.foodTypes.length === 0;

  useEffect(() => {
    if (isError) notifyCritical("browse/fetch", "Failed to load experience listings");
  }, [isError]);

  // ── Lanes (operator 2026-07-22): Populair · Nieuw · per-kind rails ─────────
  // Populair mixes activity categories and cuisines, ranked by how many hidden
  // venues each holds (the only popularity signal the mystery model exposes).
  const popular: MixedItem[] = [
    ...discovery.categories.map((taxon): MixedItem => ({ cardKind: "category", taxon })),
    ...discovery.foodTypes.map((taxon): MixedItem => ({ cardKind: "food_type", taxon })),
  ]
    .filter(
      (i) =>
        filterKind === "" ||
        (filterKind === "activity" && i.cardKind === "category") ||
        (filterKind === "restaurant" && i.cardKind === "food_type")
    )
    .sort((a, b) => b.taxon.count - a.taxon.count || a.taxon.slug.localeCompare(b.taxon.slug))
    .slice(0, 8);

  // Nieuw: themes are the only entities with a recency signal (newest ids
  // first) — the lane grows honest recency data as the catalog does.
  const newest = [...discovery.presets].sort((a, b) => b.themeId - a.themeId).slice(0, 8);

  const showActivities = filterKind === "" || filterKind === "activity";
  const showRestaurants = filterKind === "" || filterKind === "restaurant";
  // Themed evenings bundle an activity AND a restaurant (operator 2026-07-23):
  // they stay visible under either kind chip; only the pure other-kind lanes
  // drop. The Thema's chip narrows to the theme lanes only.
  const showPopular = popular.length > 0 && filterKind !== "theme";
  const showNew = newest.length > 0;

  return (
    <div className="max-w-5xl mx-auto px-4 py-10 space-y-8">
      {/* Page header */}
      <div className="space-y-2">
        <h1 className="font-display font-extrabold text-3xl text-ink tracking-tight">
          {t("browse.title")}
        </h1>
        <p className="font-sans text-ink-soft">{t("browse.subtitle")}</p>
      </div>

      {/* Filter rail — one horizontal chip row (kind · city), scrolls on
          narrow screens like the e-commerce filter bars it mirrors. */}
      <div
        className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1"
        data-testid="browse-filters"
      >
        <div className="flex items-center gap-2" data-testid="browse-filter-kind">
          {kindOptions.map(({ value, label, icon }) => (
            <Chip
              key={value}
              icon={icon}
              selected={filterKind === value}
              onClick={() => setFilterKind(filterKind === value ? "" : value)}
              className="flex-none"
            >
              {label}
            </Chip>
          ))}
        </div>
        <span className="h-6 w-px flex-none bg-cream-deep" aria-hidden="true" />
        {/* Single-city launch: Antwerp is always on — the chip communicates
            scope today and becomes a real selector when city #2 lands. */}
        <span data-testid="browse-filter-city" className="flex-none">
          <Chip icon={<span aria-hidden="true">📍</span>} selected onClick={() => {}}>
            {t("browse.cityAntwerp")}
          </Chip>
        </span>
      </div>

      {/* Sections — explicit loading / error / empty / data states */}
      {isLoading ? (
        <BrowsePageSkeleton />
      ) : isError ? (
        <QueryError message={t("browse.error")} onRetry={() => refetch()} />
      ) : isEmpty ? (
        <EmptyState
          title={t("browse.emptyTitle")}
          body={t("browse.emptyBody")}
          data-testid="browse-empty"
        />
      ) : (
        <div className="space-y-10" data-testid="browse-grid">
          {showPopular && (
            <Lane
              title={t("browse.lanePopular")}
              icon={<span>🔥</span>}
              data-testid="browse-lane-popular"
            >
              {popular.map((item) => (
                <DiscoveryCard
                  key={`${item.cardKind}:${item.taxon.slug}`}
                  kind={item.cardKind}
                  taxon={item.taxon}
                />
              ))}
            </Lane>
          )}
          {showNew && (
            <Lane
              title={t("browse.laneNew")}
              icon={<SparkIcon className="w-5 h-5" />}
              data-testid="browse-lane-new"
            >
              {newest.map((preset) => (
                <DiscoveryCard key={preset.slug} kind="theme" preset={preset} />
              ))}
            </Lane>
          )}
          {showActivities && discovery.categories.length > 0 && (
            <Lane
              title={t("browse.sectionCategories")}
              icon={<TicketIcon className="w-5 h-5" />}
              data-testid="browse-section-categories"
            >
              {discovery.categories.map((taxon) => (
                <DiscoveryCard key={taxon.slug} kind="category" taxon={taxon} />
              ))}
            </Lane>
          )}
          {showRestaurants && discovery.foodTypes.length > 0 && (
            <Lane
              title={t("browse.sectionCuisines")}
              icon={<ForkIcon className="w-5 h-5" />}
              data-testid="browse-section-cuisines"
            >
              {discovery.foodTypes.map((taxon) => (
                <DiscoveryCard key={taxon.slug} kind="food_type" taxon={taxon} />
              ))}
            </Lane>
          )}
          {discovery.presets.length > 0 && (
            <Lane
              title={t("browse.sectionThemes")}
              icon={<SparkIcon className="w-5 h-5" />}
              data-testid="browse-section-themes"
            >
              {discovery.presets.map((preset) => (
                <DiscoveryCard key={preset.slug} kind="theme" preset={preset} />
              ))}
            </Lane>
          )}
        </div>
      )}
    </div>
  );
}
