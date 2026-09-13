import React, { useMemo } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { api } from "../lib/api";
import { useSeo } from "../components/Seo";
import { ButtonLink } from "../components/ui/ButtonLink";
import { Tag } from "../components/ui/Tag";
import { Sparkle } from "../components/ui/Sparkle";
import { QueryError } from "../components/ui/QueryError";
import { Lane } from "../components/ui/Lane";
import { DiscoveryCard } from "../components/ui/DiscoveryCard";
import { aggregateDiscovery, type DiscoverySourceRow } from "../lib/discovery";
import type { BookingStatus } from "@novel/shared";

interface BookingSummary {
  id: number;
  type: string;
  status: BookingStatus;
  date: string;
  groupSize: number;
}

export function HomePage() {
  const { t } = useTranslation();
  useSeo("home");

  const {
    data: bookings = [],
    isLoading: bookingsLoading,
    isError: bookingsError,
    refetch,
  } = useQuery<BookingSummary[]>({
    queryKey: ["bookings"],
    queryFn: () => api.get<BookingSummary[]>("/bookings"),
  });

  const { data: browseData, isLoading: browseLoading } = useQuery<{
    results: DiscoverySourceRow[];
  }>({
    queryKey: ["browse-home"],
    queryFn: () => api.get<{ results: DiscoverySourceRow[] }>("/browse?limit=200"),
    staleTime: 5 * 60 * 1000,
  });

  // Discovery mirrors the BOOKING vocabularies (operator 2026-07-08): one card
  // per theme preset, activity category and restaurant food type — venue-level
  // rows are mystery-safe and therefore indistinguishable on their own.
  const discovery = useMemo(
    () => aggregateDiscovery(browseData?.results ?? []),
    [browseData],
  );

  const upcoming = bookings.filter(
    (b) => !["completed", "cancelled", "no_availability"].includes(b.status),
  );
  const past = bookings.filter((b) =>
    ["completed", "cancelled", "no_availability"].includes(b.status),
  );

  if (bookingsLoading) {
    return (
      <div
        className="flex items-center justify-center py-24"
        role="status"
        aria-label={t("common.loading")}
      >
        <span className="font-marker text-2xl text-ink animate-pulse">novel?</span>
      </div>
    );
  }

  if (bookingsError) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-10">
        <QueryError onRetry={() => refetch()} />
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto px-4 py-10 space-y-12">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h1 className="font-marker text-3xl text-ink">{t("home.title")}</h1>
        <ButtonLink to="/book" variant="primary" size="sm">
          {t("home.bookNew")}
        </ButtonLink>
      </div>

      {/* Upcoming bookings */}
      <section className="space-y-4">
        <h2 className="font-sans font-semibold text-xl text-ink flex items-center gap-2">
          <Sparkle size={16} />
          {t("home.upcoming")}
        </h2>
        {upcoming.length === 0 ? (
          <p className="font-hand text-ink-soft">{t("home.noUpcoming")}</p>
        ) : (
          <div className="space-y-3">
            {upcoming.map((b) => (
              <BookingRow key={b.id} booking={b} />
            ))}
          </div>
        )}
      </section>

      {/* Past bookings (only shown when non-empty) */}
      {past.length > 0 && (
        <section className="space-y-4">
          <h2 className="font-sans font-semibold text-xl text-ink-soft">
            {t("home.past")}
          </h2>
          <div className="space-y-3">
            {past.map((b) => (
              <BookingRow key={b.id} booking={b} />
            ))}
          </div>
        </section>
      )}

      {/* Discovery: the booking vocabularies as three lanes — activities,
          theme nights, restaurants (operator order). One card per taxon,
          every card the same DiscoveryCard component. */}
      <div className="space-y-10" data-testid="home-lanes">
        <Lane
          title={t("home.lanes.categories")}
          isLoading={browseLoading}
          isEmpty={!browseLoading && discovery.categories.length === 0}
          data-testid="lane-categories"
        >
          {discovery.categories.map((taxon) => (
            <DiscoveryCard key={taxon.slug} kind="category" taxon={taxon} />
          ))}
        </Lane>
        <Lane
          title={t("home.lanes.themes")}
          isLoading={browseLoading}
          isEmpty={!browseLoading && discovery.presets.length === 0}
          data-testid="lane-themes"
        >
          {discovery.presets.map((preset) => (
            <DiscoveryCard key={preset.slug} kind="theme" preset={preset} />
          ))}
        </Lane>
        <Lane
          title={t("home.lanes.cuisines")}
          isLoading={browseLoading}
          isEmpty={!browseLoading && discovery.foodTypes.length === 0}
          data-testid="lane-cuisines"
        >
          {discovery.foodTypes.map((taxon) => (
            <DiscoveryCard key={taxon.slug} kind="food_type" taxon={taxon} />
          ))}
        </Lane>
      </div>
    </div>
  );
}

function BookingRow({ booking }: { booking: BookingSummary }) {
  const { t } = useTranslation();
  return (
    <Link
      to={`/bookings/${booking.id}`}
      className="flex items-center justify-between p-4 rounded-novel bg-white shadow-novel hover:shadow-novel-lift transition-shadow"
    >
      <div className="space-y-1">
        <p className="font-sans font-semibold text-ink capitalize">{booking.type}</p>
        <p className="text-sm text-ink-soft font-hand">{booking.date}</p>
      </div>
      <Tag>{t(`home.status.${booking.status}`)}</Tag>
    </Link>
  );
}
