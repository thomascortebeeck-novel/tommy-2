import React, { useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { api } from "../lib/api";
import { notifyCritical } from "../lib/notify";
import { useSeo } from "../components/Seo";
import { DiscoveryCard } from "../components/ui/DiscoveryCard";
import { BrowsePageSkeleton } from "../components/ui/BrowsePageSkeleton";
import { EmptyState } from "../components/ui/EmptyState";
import { QueryError } from "../components/ui/QueryError";
import { Chip } from "../components/ui/Chip";
import { aggregateDiscovery, type DiscoverySourceRow } from "../lib/discovery";
import type { BookingType } from "@novel/shared";

type OccasionFilter = BookingType | "";
type BudgetFilter = number | "";

export function BrowsePage() {
  const { t } = useTranslation();
  useSeo("browse");
  const [filterOccasion, setFilterOccasion] = useState<OccasionFilter>("");
  const [filterBudget, setFilterBudget] = useState<BudgetFilter>("");

  const occasionOptions: Array<{ value: OccasionFilter; label: string }> = [
    { value: "", label: t("browse.occasionAll") },
    { value: "single", label: t("browse.occasion_single") },
    { value: "multi", label: t("browse.occasion_multi") },
    { value: "themed", label: t("browse.occasion_themed") },
  ];

  const budgetOptions: Array<{ value: BudgetFilter; label: string }> = [
    { value: "", label: t("browse.budgetAll") },
    { value: 1, label: "€" },
    { value: 2, label: "€€" },
    { value: 3, label: "€€€" },
    { value: 4, label: "€€€€" },
    { value: 5, label: "€€€€€" },
  ];

  const { data, isLoading, isError, refetch } = useQuery<{ results: DiscoverySourceRow[] }>({
    queryKey: ["experiences", filterOccasion, filterBudget],
    queryFn: () => {
      const params = new URLSearchParams();
      if (filterOccasion) params.set("type", filterOccasion);
      if (filterBudget) params.set("budgetTier", String(filterBudget));
      // Aggregate over the whole catalog page (API max), not the default 50 —
      // otherwise a venue-heavy catalog starves the later sections.
      params.set("limit", "200");
      return api.get<{ results: DiscoverySourceRow[] }>(`/browse?${params}`);
    },
  });
  // Discovery mirrors the BOOKING vocabularies (operator 2026-07-08): theme
  // presets, activity categories, restaurant food types. The aggregation
  // follows the active filters, so a taxon with no matching venues drops out.
  const discovery = aggregateDiscovery(data?.results ?? []);
  const isEmpty =
    discovery.presets.length === 0 &&
    discovery.categories.length === 0 &&
    discovery.foodTypes.length === 0;

  useEffect(() => {
    if (isError) notifyCritical("browse/fetch", "Failed to load experience listings");
  }, [isError]);


  return (
    <div className="max-w-5xl mx-auto px-4 py-10 space-y-8">
      {/* Page header */}
      <div className="space-y-2">
        <h1 className="font-display font-extrabold text-3xl text-ink tracking-tight">
          {t("browse.title")}
        </h1>
        <p className="font-sans text-ink-soft">{t("browse.subtitle")}</p>
      </div>

      {/* Pill-toggle filter bar */}
      <div
        className="space-y-4 p-5 bg-white rounded-novel-lg shadow-novel-long"
        data-testid="browse-filters"
      >
        {/* Occasion row */}
        <div className="space-y-2">
          <p className="font-display font-semibold text-xs text-ink-soft uppercase tracking-widest">
            {t("browse.filterOccasion")}
          </p>
          <div className="flex flex-wrap gap-2" data-testid="browse-filter-occasion">
            {occasionOptions.map(({ value, label }) => (
              <Chip
                key={String(value)}
                selected={filterOccasion === value}
                onClick={() => setFilterOccasion(value)}
              >
                {label}
              </Chip>
            ))}
          </div>
        </div>

        {/* Budget row */}
        <div className="space-y-2">
          <p className="font-display font-semibold text-xs text-ink-soft uppercase tracking-widest">
            {t("browse.filterBudget")}
          </p>
          <div className="flex flex-wrap gap-2" data-testid="browse-filter-budget">
            {budgetOptions.map(({ value, label }) => (
              <Chip
                key={String(value)}
                selected={filterBudget === value}
                onClick={() => setFilterBudget(value)}
              >
                {label}
              </Chip>
            ))}
          </div>
        </div>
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
          {discovery.categories.length > 0 && (
            <section className="space-y-4" data-testid="browse-section-categories">
              <h2 className="font-display font-bold text-xl text-ink">
                {t("browse.sectionCategories")}
              </h2>
              <div className="flex flex-wrap gap-4 justify-center sm:justify-start">
                {discovery.categories.map((taxon) => (
                  <DiscoveryCard key={taxon.slug} kind="category" taxon={taxon} />
                ))}
              </div>
            </section>
          )}
          {discovery.presets.length > 0 && (
            <section className="space-y-4" data-testid="browse-section-themes">
              <h2 className="font-display font-bold text-xl text-ink">
                {t("browse.sectionThemes")}
              </h2>
              <div className="flex flex-wrap gap-4 justify-center sm:justify-start">
                {discovery.presets.map((preset) => (
                  <DiscoveryCard key={preset.slug} kind="theme" preset={preset} />
                ))}
              </div>
            </section>
          )}
          {discovery.foodTypes.length > 0 && (
            <section className="space-y-4" data-testid="browse-section-cuisines">
              <h2 className="font-display font-bold text-xl text-ink">
                {t("browse.sectionCuisines")}
              </h2>
              <div className="flex flex-wrap gap-4 justify-center sm:justify-start">
                {discovery.foodTypes.map((taxon) => (
                  <DiscoveryCard key={taxon.slug} kind="food_type" taxon={taxon} />
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
