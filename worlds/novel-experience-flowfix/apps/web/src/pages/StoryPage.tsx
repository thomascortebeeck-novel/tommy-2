import React from "react";
import { Link, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { api } from "../lib/api";
import { useSeo } from "../components/Seo";
import { QueryError } from "../components/ui/QueryError";
import { Skeleton } from "../components/ui/Skeleton";
import { EmptyState } from "../components/ui/EmptyState";
import { ButtonLink } from "../components/ui/ButtonLink";
import { SlotKindIcon } from "../components/ui/icons";

/**
 * Experience MEMORY view (operator 2026-07-22): the story of a completed
 * evening — the venues (revealed post-completion by product decision: the
 * mystery ends when the evening does), the WhatsApp conversation, and the
 * guest's own review. Owner-only; the API 409s until status = completed.
 */

interface Story {
  bookingId: number;
  type: string;
  date: string;
  groupSize: number;
  venues: Array<{
    slot_type: string;
    confirmed_time: string | null;
    name: string | null;
    address: string | null;
  }>;
  thread: Array<{
    direction: "in" | "out";
    body: string;
    at: string;
    mediaUrl: string | null;
  }>;
  review: { rating: number; comment: string | null; created_at: string } | null;
}

export function StoryPage() {
  const { t, i18n } = useTranslation();
  useSeo("home");
  const { id } = useParams<{ id: string }>();
  const locale = i18n.language === "nl" ? "nl-BE" : "en-GB";

  const { data, isLoading, isError, error, refetch } = useQuery<Story>({
    queryKey: ["booking-story", id],
    queryFn: () => api.get<Story>(`/bookings/${id}/story`),
    retry: false,
  });

  if (isLoading) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-10 space-y-4">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} radius="lg" className="h-24 w-full" />
        ))}
      </div>
    );
  }

  // 409 not_completed → the evening isn't over yet: send them to the live page.
  const notCompleted = isError && error instanceof Error && error.message.includes("not_completed");
  if (notCompleted) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-10">
        <EmptyState
          title={t("story.notCompletedTitle")}
          body={t("story.notCompletedBody")}
          data-testid="story-not-completed"
          action={
            <ButtonLink to={`/bookings/${id}`} variant="primary" size="sm">
              {t("story.toLiveStatus")}
            </ButtonLink>
          }
        />
      </div>
    );
  }
  if (isError || !data) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-10">
        <QueryError onRetry={() => refetch()} />
      </div>
    );
  }

  const fmtDate = new Intl.DateTimeFormat(locale, {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date(`${data.date}T12:00:00`));
  const fmtTime = (iso: string) =>
    new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit" }).format(new Date(iso));

  return (
    <div className="max-w-2xl mx-auto px-4 py-10 space-y-8" data-testid="story-page">
      <div className="space-y-1">
        <Link to="/home" className="text-sm text-periwinkle underline">
          ← {t("story.back")}
        </Link>
        <h1 className="font-marker text-3xl text-ink">{t("story.title")}</h1>
        <p className="font-hand text-ink-soft">{fmtDate}</p>
      </div>

      {/* Venues — the reveal */}
      <section className="space-y-3" data-testid="story-venues">
        <h2 className="font-sans font-semibold text-lg text-ink">{t("story.venuesTitle")}</h2>
        {data.venues.map((v, i) => (
          <div
            key={i}
            className="flex items-start gap-3 rounded-novel-lg bg-white p-4 shadow-novel"
          >
            <span className="mt-0.5 text-magenta-deep">
              <SlotKindIcon kind={v.slot_type === "restaurant" ? "restaurant" : "activity"} className="w-5 h-5" />
            </span>
            <div className="space-y-0.5">
              <p className="font-display font-bold text-ink">
                {v.name ?? t("story.venueUnknown")}
              </p>
              {v.address && <p className="text-sm text-ink-soft">{v.address}</p>}
              {v.confirmed_time && (
                <p className="font-hand text-xs text-ink-soft">{fmtTime(v.confirmed_time)}</p>
              )}
            </div>
          </div>
        ))}
        {data.venues.length === 0 && (
          <p className="font-hand text-ink-soft">{t("story.venuesEmpty")}</p>
        )}
      </section>

      {/* Review */}
      <section className="space-y-2" data-testid="story-review">
        <h2 className="font-sans font-semibold text-lg text-ink">{t("story.reviewTitle")}</h2>
        {data.review ? (
          <div className="rounded-novel-lg bg-white p-4 shadow-novel space-y-1">
            <p className="text-lg" aria-label={t("home.ratingLabel", { rating: data.review.rating })}>
              {"★".repeat(data.review.rating)}
              <span className="text-cream-deep">{"★".repeat(5 - data.review.rating)}</span>
            </p>
            {data.review.comment && (
              <p className="font-hand text-sm text-ink-soft">"{data.review.comment}"</p>
            )}
          </div>
        ) : (
          <ButtonLink to={`/bookings/${id}`} variant="outline" size="sm" data-testid="story-review-cta">
            {t("home.reviewCta")}
          </ButtonLink>
        )}
      </section>

      {/* WhatsApp thread — the story of the evening */}
      <section className="space-y-3" data-testid="story-thread">
        <h2 className="font-sans font-semibold text-lg text-ink">{t("story.threadTitle")}</h2>
        {data.thread.length === 0 ? (
          <p className="font-hand text-ink-soft">{t("story.threadEmpty")}</p>
        ) : (
          <div className="space-y-2 rounded-novel-lg bg-cream-deep p-4">
            {data.thread.map((m, i) => (
              <div key={i} className={`flex ${m.direction === "in" ? "justify-end" : "justify-start"}`}>
                <div
                  className={[
                    "max-w-[80%] rounded-novel px-3 py-2 text-sm whitespace-pre-line",
                    m.direction === "in" ? "bg-magenta/10 text-ink" : "bg-white text-ink shadow-sm",
                  ].join(" ")}
                >
                  {m.mediaUrl && (
                    <img src={m.mediaUrl} alt="" className="mb-1.5 max-h-40 rounded object-cover" loading="lazy" />
                  )}
                  <p>{m.body}</p>
                  <p className="mt-1 text-[10px] text-ink-soft/70">{fmtTime(m.at)}</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
