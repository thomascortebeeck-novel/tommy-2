import React from "react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { api } from "../lib/api";
import { Lane } from "./ui/Lane";
import { DiscoveryCard } from "./ui/DiscoveryCard";
import { TicketIcon, ForkIcon, SparkIcon } from "./ui/icons";
import {
  aggregateDiscovery,
  type DiscoverySourceRow,
  type DiscoveryTaxonomyImages,
} from "../lib/discovery";

/**
 * "Tonight's surprises" — a PUBLIC taster of the discovery cards on the landing
 * page (DESIGN-TARGET §C). Operator direction 2026-07-08: the landing shows the
 * SAME DiscoveryCard lanes as the signed-in Home page and the Browse grid —
 * activities, theme nights, restaurants — fed by the public /browse endpoint
 * (guest-neutral since J1). Venue names stay sealed until day_of.
 *
 * Marketing surface resilience: if the catalog fails or is empty the whole
 * section drops out quietly — the landing must never look broken.
 */
export function TonightLanes() {
  const { t } = useTranslation();

  const { data, isLoading, isError } = useQuery({
    queryKey: ["browse-landing"],
    queryFn: () =>
      api.get<{ results: DiscoverySourceRow[]; taxonomy?: DiscoveryTaxonomyImages }>(
        "/browse?limit=200"
      ),
    staleTime: 5 * 60 * 1000,
    retry: false,
  });

  const discovery = aggregateDiscovery(data?.results ?? [], data?.taxonomy);
  const isEmpty =
    discovery.presets.length === 0 &&
    discovery.categories.length === 0 &&
    discovery.foodTypes.length === 0;

  if (isError || (!isLoading && isEmpty)) {
    return null;
  }

  return (
    <section className="py-[74px] bg-cream">
      <div className="max-w-6xl mx-auto px-4 flex flex-col items-center text-center gap-3 mb-10">
        <p className="font-marker text-sm font-bold uppercase tracking-[0.14em] text-magenta-deep">
          {t("landing.tonight.kicker")}
        </p>
        <h2 className="font-marker text-4xl text-ink">{t("landing.tonight.title")}</h2>
        <p className="font-hand text-xl text-ink-soft max-w-lg leading-relaxed">
          {t("landing.tonight.subtitle")}
        </p>
      </div>

      <div className="max-w-6xl mx-auto px-4 space-y-8">
        {(isLoading || discovery.categories.length > 0) && (
          <Lane
            title={t("landing.tonight.laneCategories")}
            icon={<TicketIcon className="w-5 h-5" />}
            isLoading={isLoading}
            data-testid="lane-categories"
          >
            {discovery.categories.map((taxon) => (
              <DiscoveryCard key={taxon.slug} kind="category" taxon={taxon} />
            ))}
          </Lane>
        )}
        {discovery.presets.length > 0 && (
          <Lane
            title={t("landing.tonight.laneThemes")}
            icon={<SparkIcon className="w-5 h-5" />}
            data-testid="lane-themes"
          >
            {discovery.presets.map((preset) => (
              <DiscoveryCard key={preset.slug} kind="theme" preset={preset} />
            ))}
          </Lane>
        )}
        {discovery.foodTypes.length > 0 && (
          <Lane
            title={t("landing.tonight.laneCuisines")}
            icon={<ForkIcon className="w-5 h-5" />}
            data-testid="lane-cuisines"
          >
            {discovery.foodTypes.map((taxon) => (
              <DiscoveryCard key={taxon.slug} kind="food_type" taxon={taxon} />
            ))}
          </Lane>
        )}
      </div>

      <p className="mt-8 px-4 text-center font-hand text-lg text-ink-soft">
        {t("landing.tonight.footnote")}
      </p>
    </section>
  );
}
