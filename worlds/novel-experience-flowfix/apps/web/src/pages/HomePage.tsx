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
import { TicketIcon, ForkIcon, SparkIcon } from "../components/ui/icons";
import { DiscoveryCard } from "../components/ui/DiscoveryCard";
import {
  aggregateDiscovery,
  type DiscoverySourceRow,
  type DiscoveryTaxonomyImages,
} from "../lib/discovery";
import { tasteArchetype } from "../lib/archetype";
import type { BookingStatus } from "@novel/shared";

/**
 * Logged-in home = personal DASHBOARD (operator 2026-07-22): upcoming-
 * experience hero (or suggestions when none), stats strip with the taste
 * archetype, past experiences as clickable memory cards, gift CTA. The three
 * discovery lanes moved to /browse, which owns that job now.
 */

interface BookingSummary {
  id: number;
  type: string;
  status: BookingStatus;
  date: string;
  groupSize: number;
  /** Guest's chosen start time — the honest countdown target (exact venue
   *  times only exist day-of). */
  startTimePref?: string | null;
  /** Joined review stars; null = not reviewed yet. */
  rating: number | null;
  /** Rebook deep-link sources ("Verras me opnieuw"). */
  themeSlug?: string | null;
  slots?: Array<{ slotType: string; category: string | null }>;
}

/** /book deep link that recreates this evening's shape (mystery-safe: taxa
 *  and Novel theme slugs only, never venues). */
function rebookHref(b: BookingSummary): string {
  if (b.type === "themed" && b.themeSlug) return `/book?theme=${encodeURIComponent(b.themeSlug)}`;
  const steered = (b.slots ?? []).find((s) => s.category);
  if (steered?.category) {
    const param = steered.slotType === "restaurant" ? "food" : "category";
    return `/book?${param}=${encodeURIComponent(steered.category)}`;
  }
  return "/book";
}

interface ProfileSummary {
  memberSince?: string;
  tasteProfileDone?: boolean;
  stats?: { planned: number; past: number; venuesVisited?: number };
}

interface TasteAxesRow {
  axis_active_calm: number;
  axis_handson_spectator: number;
  axis_novelty_comfort: number;
  axis_heady_sensory: number;
  axis_lively_intimate: number;
}

/** Days from today (local) until an ISO date — 0 = today, negative = past. */
function daysUntil(isoDate: string): number {
  const target = new Date(`${isoDate}T00:00:00`);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((target.getTime() - today.getTime()) / 86_400_000);
}

export function HomePage() {
  const { t, i18n } = useTranslation();
  useSeo("home");
  const locale = i18n.language === "nl" ? "nl-BE" : "en-GB";

  // Minute tick keeps the hero countdown honest while the tab stays open.
  const [nowMs, setNowMs] = React.useState(() => Date.now());
  React.useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);

  const {
    data: bookings = [],
    isLoading: bookingsLoading,
    isError: bookingsError,
    refetch,
  } = useQuery<BookingSummary[]>({
    queryKey: ["bookings"],
    queryFn: () => api.get<BookingSummary[]>("/bookings"),
  });

  const { data: profile } = useQuery<ProfileSummary>({
    queryKey: ["profile"],
    queryFn: () => api.get<ProfileSummary>("/me/profile"),
    staleTime: 60_000,
    retry: false,
  });

  const { data: taste } = useQuery<TasteAxesRow>({
    queryKey: ["taste-profile"],
    queryFn: () => api.get<TasteAxesRow>("/me/taste-profile"),
    staleTime: 5 * 60 * 1000,
    retry: false,
  });

  const upcoming = bookings
    .filter((b) => !["completed", "cancelled", "no_availability"].includes(b.status))
    .sort((a, b) => a.date.localeCompare(b.date));
  const nextBooking = upcoming[0] ?? null;
  const completed = bookings.filter((b) => b.status === "completed");

  // Suggestions replace the hero only when nothing is planned.
  const { data: browseData, isLoading: browseLoading } = useQuery<{
    results: DiscoverySourceRow[];
    taxonomy?: DiscoveryTaxonomyImages;
  }>({
    queryKey: ["browse-home"],
    queryFn: () =>
      api.get<{ results: DiscoverySourceRow[]; taxonomy?: DiscoveryTaxonomyImages }>(
        "/browse?limit=200"
      ),
    staleTime: 5 * 60 * 1000,
    enabled: !bookingsLoading && !nextBooking,
  });
  const suggestions = useMemo(() => {
    const d = aggregateDiscovery(browseData?.results ?? [], browseData?.taxonomy);
    const mixed = [
      ...d.categories.map((taxon) => ({ kind: "category" as const, taxon, preset: undefined })),
      ...d.foodTypes.map((taxon) => ({ kind: "food_type" as const, taxon, preset: undefined })),
    ].sort((a, b) => b.taxon.count - a.taxon.count || a.taxon.slug.localeCompare(b.taxon.slug));
    const newestTheme = [...d.presets].sort((a, b) => b.themeId - a.themeId)[0];
    return { mixed: mixed.slice(0, 6), theme: newestTheme ?? null };
  }, [browseData]);

  const archetype = taste ? tasteArchetype({
    active_calm: taste.axis_active_calm,
    handson_spectator: taste.axis_handson_spectator,
    novelty_comfort: taste.axis_novelty_comfort,
    heady_sensory: taste.axis_heady_sensory,
    lively_intimate: taste.axis_lively_intimate,
  }) : null;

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

  const fmtDate = (iso: string) =>
    new Intl.DateTimeFormat(locale, { weekday: "long", day: "numeric", month: "long" }).format(
      new Date(`${iso}T12:00:00`)
    );
  const memberSince = profile?.memberSince
    ? new Intl.DateTimeFormat(locale, { month: "long", year: "numeric" }).format(
        new Date(profile.memberSince)
      )
    : null;

  return (
    <div className="max-w-3xl mx-auto px-4 py-10 space-y-10">
      {/* Header */}
      <div className="flex items-center justify-between gap-3">
        <h1 className="font-marker text-3xl text-ink">{t("home.title")}</h1>
        <ButtonLink to="/book" variant="primary" size="sm">
          {t("home.bookNew")}
        </ButtonLink>
      </div>

      {/* Upcoming hero OR suggestions */}
      {nextBooking ? (
        <Link
          to={`/bookings/${nextBooking.id}`}
          data-testid="upcoming-hero"
          className="block rounded-novel-lg p-6 text-white shadow-novel-long transition-transform motion-safe:hover:-translate-y-0.5"
          style={{ background: "linear-gradient(120deg,#7c3aed,#a855f7 55%,#ec4899)" }}
        >
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-2">
              <p className="font-display font-bold text-xs uppercase tracking-widest text-white/80">
                {t("home.upcoming")}
              </p>
              <p className="font-display font-extrabold text-2xl capitalize">
                {t(`home.type.${nextBooking.type}`, { defaultValue: nextBooking.type })}
              </p>
              <p className="font-hand text-white/90">{fmtDate(nextBooking.date)}</p>
              <p className="text-sm text-white/80">
                {t("home.heroGroup", { count: nextBooking.groupSize })} ·{" "}
                {t(`home.status.${nextBooking.status}`)}
              </p>
            </div>
            <div className="rounded-novel bg-white/15 px-4 py-3 text-center" data-testid="hero-countdown">
              {(() => {
                // Days-granular from afar; inside 48h it counts down to the
                // guest's chosen start time (hours+minutes, minute tick).
                const days = daysUntil(nextBooking.date);
                const target = new Date(
                  `${nextBooking.date}T${nextBooking.startTimePref ?? "19:00"}:00`
                ).getTime();
                const ms = target - nowMs;
                if (ms <= 0) {
                  return <p className="font-display font-extrabold text-xl">{t("home.countdownToday")}</p>;
                }
                if (days >= 2) {
                  return (
                    <>
                      <p className="font-display font-extrabold text-3xl tabular-nums">{days}</p>
                      <p className="text-xs uppercase tracking-widest text-white/80">
                        {t("home.countdownDays", { count: days })}
                      </p>
                    </>
                  );
                }
                const hours = Math.floor(ms / 3_600_000);
                const minutes = Math.floor((ms % 3_600_000) / 60_000);
                return (
                  <>
                    <p className="font-display font-extrabold text-2xl tabular-nums">
                      {t("home.countdownIn", { hours, minutes })}
                    </p>
                    <p className="text-xs uppercase tracking-widest text-white/80">
                      {t("home.countdownUntilStart")}
                    </p>
                  </>
                );
              })()}
            </div>
          </div>
          {upcoming.length > 1 && (
            <p className="mt-3 text-xs text-white/75">
              {t("home.moreUpcoming", { count: upcoming.length - 1 })}
            </p>
          )}
        </Link>
      ) : (
        <section className="space-y-4" data-testid="home-suggestions">
          <h2 className="font-sans font-semibold text-xl text-ink flex items-center gap-2">
            <Sparkle size={16} />
            {t("home.noUpcomingTitle")}
          </h2>
          <p className="font-hand text-ink-soft">{t("home.noUpcoming")}</p>
          <Lane
            title={t("home.suggestionsLane")}
            icon={<span>🔥</span>}
            isLoading={browseLoading}
            isEmpty={!browseLoading && suggestions.mixed.length === 0 && !suggestions.theme}
            data-testid="home-suggestions-lane"
          >
            {suggestions.theme && (
              <DiscoveryCard kind="theme" preset={suggestions.theme} />
            )}
            {suggestions.mixed.map((s) => (
              <DiscoveryCard key={`${s.kind}:${s.taxon.slug}`} kind={s.kind} taxon={s.taxon} />
            ))}
          </Lane>
        </section>
      )}

      {/* Stats strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4" data-testid="home-stats">
        <StatTile
          label={t("home.statExperiences")}
          value={String(profile?.stats?.past ?? completed.length)}
          emoji="🎉"
        />
        <StatTile
          label={t("home.statVenues")}
          value={String(profile?.stats?.venuesVisited ?? 0)}
          emoji="📍"
        />
        {archetype ? (
          <StatTile
            label={t("home.statArchetype")}
            value={t(`home.archetype.${archetype}`)}
            emoji="✨"
            testId="archetype-tile"
            hint={t(`home.archetypeHint.${archetype}`)}
          />
        ) : (
          <Link
            to="/profile"
            className="rounded-novel-lg bg-white p-4 shadow-novel transition-transform motion-safe:hover:-translate-y-0.5"
            data-testid="archetype-cta"
          >
            <p className="text-xl" aria-hidden="true">✨</p>
            <p className="font-display font-bold text-sm text-ink">{t("home.statArchetype")}</p>
            <p className="font-hand text-xs text-magenta-deep">{t("home.archetypeCta")}</p>
          </Link>
        )}
        <StatTile
          label={t("home.statMemberSince")}
          value={memberSince ?? "—"}
          emoji="💌"
        />
      </div>

      {/* Past experiences — clickable memory cards */}
      {completed.length > 0 && (
        <Lane
          title={t("home.pastLane")}
          icon={<span>📸</span>}
          data-testid="home-past-lane"
        >
          {completed.map((b) => (
            <PastCard key={b.id} booking={b} fmtDate={fmtDate} />
          ))}
        </Lane>
      )}

      {/* Other upcoming (beyond the hero) as simple rows */}
      {upcoming.length > 1 && (
        <section className="space-y-3" data-testid="home-other-upcoming">
          <h2 className="font-sans font-semibold text-lg text-ink">{t("home.alsoPlanned")}</h2>
          {upcoming.slice(1).map((b) => (
            <Link
              key={b.id}
              to={`/bookings/${b.id}`}
              className="flex items-center justify-between p-4 rounded-novel bg-white shadow-novel hover:shadow-novel-lift transition-shadow"
            >
              <div className="space-y-1">
                <p className="font-sans font-semibold text-ink capitalize">
                  {t(`home.type.${b.type}`, { defaultValue: b.type })}
                </p>
                <p className="text-sm text-ink-soft font-hand">{fmtDate(b.date)}</p>
              </div>
              <Tag>{t(`home.status.${b.status}`)}</Tag>
            </Link>
          ))}
        </section>
      )}

      {/* Gift CTA */}
      <Link
        to="/gift"
        data-testid="home-gift-cta"
        className="flex items-center justify-between gap-4 rounded-novel-lg bg-cream-deep p-5 transition-transform motion-safe:hover:-translate-y-0.5"
      >
        <div className="space-y-1">
          <p className="font-display font-bold text-ink">{t("home.giftTitle")}</p>
          <p className="font-hand text-sm text-ink-soft">{t("home.giftBody")}</p>
        </div>
        <span className="text-3xl" aria-hidden="true">🎁</span>
      </Link>
    </div>
  );
}

function StatTile({
  label,
  value,
  emoji,
  hint,
  testId,
}: {
  label: string;
  value: string;
  emoji: string;
  hint?: string;
  testId?: string;
}) {
  return (
    <div className="rounded-novel-lg bg-white p-4 shadow-novel" data-testid={testId} title={hint}>
      <p className="text-xl" aria-hidden="true">{emoji}</p>
      <p className="font-display font-extrabold text-lg text-ink leading-tight">{value}</p>
      <p className="font-sans text-xs text-ink-soft">{label}</p>
    </div>
  );
}

function PastCard({
  booking,
  fmtDate,
}: {
  booking: BookingSummary;
  fmtDate: (iso: string) => string;
}) {
  const { t } = useTranslation();
  // Two links per card (story + rebook) — nested anchors are invalid HTML, so
  // the story link stretches over the card via an ::after overlay and the
  // rebook chip floats above it (relative z-10).
  return (
    <div
      data-testid="past-card"
      className="relative flex-none w-56 snap-start rounded-novel-lg bg-white p-4 shadow-novel space-y-2 transition-transform motion-safe:hover:-translate-y-0.5"
    >
      <Link
        to={`/bookings/${booking.id}/story`}
        data-testid="past-card-story"
        className="block space-y-2 after:absolute after:inset-0 after:content-['']"
      >
        <span className="flex items-center gap-1.5 text-magenta-deep" aria-hidden="true">
          {booking.type !== "restaurant" && <TicketIcon className="w-4 h-4" />}
          {booking.type !== "activity" && <ForkIcon className="w-4 h-4" />}
          {booking.type === "themed" && <SparkIcon className="w-4 h-4" />}
        </span>
        <span className="block font-display font-bold text-ink text-sm capitalize">
          {t(`home.type.${booking.type}`, { defaultValue: booking.type })}
        </span>
        <span className="block font-hand text-xs text-ink-soft">{fmtDate(booking.date)}</span>
        {booking.rating != null ? (
          <span className="block text-sm" aria-label={t("home.ratingLabel", { rating: booking.rating })}>
            {"★".repeat(booking.rating)}
            <span className="text-cream-deep">{"★".repeat(5 - booking.rating)}</span>
          </span>
        ) : (
          <span className="inline-block rounded-novel-pill bg-cream-deep px-2 py-0.5 text-[11px] text-ink-soft">
            {t("home.reviewCta")}
          </span>
        )}
        <span className="block text-[11px] text-periwinkle underline">{t("home.pastOpenStory")}</span>
      </Link>
      <Link
        to={rebookHref(booking)}
        data-testid="past-card-rebook"
        className="relative z-10 inline-flex items-center gap-1 rounded-novel-pill bg-cream-deep px-2.5 py-1 text-[11px] font-semibold text-ink-soft hover:text-ink transition-colors"
      >
        <SparkIcon className="w-3 h-3" />
        {t("home.rebookCta")}
      </Link>
    </div>
  );
}
