import React, { useEffect, useState } from "react";
import { useParams, useSearchParams, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { telemetry, SERVICE_FEE_EUR } from "@novel/shared";
import { useSeo } from "../components/Seo";
import { Tag } from "../components/ui/Tag";
import { Button } from "../components/ui/Button";
import { ButtonLink } from "../components/ui/ButtonLink";
import { Card } from "../components/ui/Card";
import { Sparkle } from "../components/ui/Sparkle";
import { Skeleton } from "../components/ui/Skeleton";
import { MysteryTimeline } from "../components/ui/MysteryTimeline";
import { RationaleChips } from "../components/ui/RationaleChips";
import { useBookingStatus, type RevealSlot } from "../lib/hooks/useBookingStatus";
import { api } from "../lib/api";
import { getAttribution } from "../lib/attribution";
import { firePurchase } from "../lib/purchaseEvent";
import { useAuth } from "../auth/AuthContext";
import type { BookingStatus } from "@novel/shared";

const PLANNING_STATUSES: BookingStatus[] = [
  "queued",
  "matching",
  "awaiting_approval",
  "approved",
  "contacting",
];

export function BookingStatusPage() {
  const { id } = useParams<{ id: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { user } = useAuth();
  useSeo("bookingStatus", id ? `/bookings/${id}` : undefined);

  // Firestore realtime — pushes status changes live, no polling (PRD §8.3, v1.1).
  const { booking, isLoading, isError } = useBookingStatus(id);

  // Self-service cancel / reschedule state (NOVA-656).
  const [confirmModal, setConfirmModal] = useState<"cancel" | "reschedule" | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [manageError, setManageError] = useState<string | null>(null);
  const [cancelSuccess, setCancelSuccess] = useState(false);

  const paymentResult = searchParams.get("payment");
  const locale = (i18n.language === "nl" ? "nl" : "en") as "nl" | "en";
  const bookingIdNum = id ? parseInt(id, 10) : null;

  // Payment retry state (J3) — re-invokes the same checkout initiation the
  // booking flow uses, redirecting back to Stripe hosted Checkout.
  const [retryPending, setRetryPending] = useState(false);
  const [retryError, setRetryError] = useState(false);

  /** Clear ?payment=… (replace, no history entry) so a refresh doesn't re-show the panel. */
  function dismissPaymentPanel() {
    const next = new URLSearchParams(searchParams);
    next.delete("payment");
    setSearchParams(next, { replace: true });
  }

  async function handleRetryPayment() {
    if (!bookingIdNum || retryPending) return;
    setRetryPending(true);
    setRetryError(false);
    try {
      // Last-touch UTM attribution rides along so the Stripe webhook can attribute
      // the conversion back to a campaign; only sent when actually captured.
      const attribution = getAttribution();
      const { url } = await api.post<{ url: string }>("/billing/checkout", {
        bookingId: bookingIdNum,
        ...(attribution ? { attribution } : {}),
      });
      window.location.href = url;
    } catch {
      setRetryError(true);
      setRetryPending(false);
    }
  }

  // Emit booking_paid once when Stripe redirects back with ?payment=success.
  useEffect(() => {
    if (paymentResult === "success" && bookingIdNum) {
      void telemetry.emit({ eventType: "booking_paid", locale, bookingId: bookingIdNum, props: {} });
    }
  }, [paymentResult, bookingIdNum, locale]);

  // GTM `purchase` dataLayer event on payment success (marketing-attribution-gtm,
  // spec §5). firePurchase is a hard no-op without advertising consent and guards
  // once-per-transaction internally, so re-running this effect never double-counts.
  const bookingType = booking?.type;
  useEffect(() => {
    if (paymentResult !== "success" || !bookingIdNum || !bookingType) return;
    const fee =
      bookingType in SERVICE_FEE_EUR
        ? SERVICE_FEE_EUR[bookingType as keyof typeof SERVICE_FEE_EUR]
        : undefined;
    void firePurchase({
      transactionId: String(bookingIdNum),
      value: fee,
      currency: "EUR",
      plan: bookingType,
      userId: user?.uid,
      email: user?.email,
    });
  }, [paymentResult, bookingIdNum, bookingType, user?.uid, user?.email]);

  async function handleManageConfirm() {
    if (!confirmModal || !id || isSubmitting) return;
    setIsSubmitting(true);
    setManageError(null);
    try {
      if (confirmModal === "reschedule") {
        await api.post<{ ok: boolean }>(`/bookings/${id}/reschedule`, {});
        setConfirmModal(null);
        navigate("/book");
      } else {
        await api.post<{ ok: boolean }>(`/bookings/${id}/cancel`, {});
        setConfirmModal(null);
        setCancelSuccess(true);
      }
    } catch (err) {
      setConfirmModal(null);
      const msg = err instanceof Error ? err.message : "";
      if (msg.includes("409")) {
        setManageError(t("bookingStatus.manage.deadlineExpired"));
      } else {
        setManageError(t("bookingStatus.manage.cancelError"));
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  if (isLoading) {
    return <BookingStatusSkeleton />;
  }

  if (isError || !booking) {
    return (
      <div className="max-w-xl mx-auto px-4 py-10 text-center space-y-4">
        <p className="font-hand text-ink-soft">{t("bookingStatus.notFound")}</p>
        <ButtonLink to="/home" variant="secondary" size="sm">
          {t("bookingStatus.back")}
        </ButtonLink>
      </div>
    );
  }

  const isPlanning = PLANNING_STATUSES.includes(booking.status);
  const isDayOf = booking.status === "day_of";
  const isConfirmed = booking.status === "confirmed";

  return (
    <div className="max-w-xl mx-auto px-4 py-10 space-y-8">
      {/* SR-only live region: the visual reveal (MysteryTimeline) is aria-hidden and
          its un-blur is motion-only, so screen-reader users would otherwise get no
          signal when the realtime status advances. Announce it politely (WCAG 4.1.3). */}
      <p className="sr-only" role="status" aria-live="polite">
        {t("bookingStatus.statusAnnounce", { status: t(`home.status.${booking.status}`) })}
      </p>

      {/* J3: payment return panels — success confirmation or cancelled retry,
          rendered prominently above the booking detail after the Stripe redirect.
          Dismiss clears ?payment=… (replaceState) so a refresh doesn't re-show. */}
      {paymentResult === "success" && (
        <PaymentSuccessPanel
          bookingType={booking.type}
          onDismiss={dismissPaymentPanel}
        />
      )}
      {paymentResult === "cancelled" && (
        <PaymentRetryPanel
          onRetry={() => void handleRetryPayment()}
          onDismiss={dismissPaymentPanel}
          pending={retryPending}
          error={retryError}
        />
      )}

      {/* NOVA-655: weather hint — shown during planning when the Fri/Sat forecast
          is rainy or cold. Reassures the user that indoor venues were prioritised
          without revealing any venue details (mystery rule intact). */}
      {isPlanning && booking.weatherHint && (
        <div
          data-testid="weather-hint"
          className="rounded-novel border border-violet-200 bg-violet-50 px-4 py-3 text-sm font-sans text-violet-800"
        >
          {t(`bookingStatus.weatherHint.${booking.weatherHint}`)}
        </div>
      )}

      <div className="flex items-center justify-between">
        <h1 className="font-marker text-3xl text-ink">{t("bookingStatus.title")}</h1>
        <Tag>{t(`home.status.${booking.status}`)}</Tag>
      </div>

      {/* Mystery timeline hero — the locked Activity→Restaurant arc, progressively
          un-blurring as the state machine advances. Never reveals a venue (locked
          mystery rule); only generic stop categories surface. */}
      <div className="rounded-novel-lg bg-cream-deep p-8 flex flex-col items-center gap-6 text-center">
        <MysteryTimeline status={booking.status} />

        {isPlanning && (
          <div className="space-y-1">
            <h2 className="font-marker text-2xl text-ink">{t("bookingStatus.beingPlanned")}</h2>
            <p className="font-hand text-ink-soft">{t("bookingStatus.beingPlannedSub")}</p>
          </div>
        )}
      </div>

      {/* Day-of reveal — surfaces venue name, address, arrival time, and directions
          for each stop. Rendered only at day_of; hidden before then (mystery rule).
          Prefers per-slot revealSlots from Firestore; falls back to legacy venue. */}
      {isDayOf && (
        <DayOfRevealSection
          slots={booking.revealSlots}
          fallbackVenue={booking.venue}
        />
      )}

      {/* Details card */}
      <div className="bg-white rounded-novel p-6 shadow-novel space-y-4">
        <Row label={t("bookingStatus.date")} value={booking.date} />
        <Row label={t("bookingStatus.time")} value={booking.startTimePref} />
        <Row
          label={t("bookingStatus.group")}
          value={`${booking.groupSize} ${t("bookingStatus.persons")}`}
        />

        {/* Venue row: hidden at day_of (venue is in the reveal section above);
            before day_of, show "Hidden until the day" to uphold the mystery rule. */}
        {!isDayOf && (
          <div className="flex justify-between items-start">
            <span className="text-sm font-medium text-ink-soft">{t("bookingStatus.venue")}</span>
            <span className="flex items-center gap-1 text-ink-soft text-sm font-hand">
              <Sparkle size={14} /> {t("bookingStatus.venueHidden")}
            </span>
          </div>
        )}

        {/* Rationale chips — non-spoiling personalisation hints. Hidden at day_of
            where the reveal section already surfaces the "why" concretely. */}
        {!isDayOf && booking.rationaleTag && booking.rationaleTag.length > 0 && (
          <RationaleChips
            tags={booking.rationaleTag}
            className="pt-3 border-t border-cream-deep"
          />
        )}

        {(isConfirmed || isDayOf) && (
          <div className="pt-2 border-t border-cream-deep flex items-center gap-2 text-magenta-deep">
            <Sparkle size={16} />
            <span className="font-hand text-ink-soft text-sm">
              {t(`home.status.${booking.status}`)}
            </span>
          </div>
        )}
      </div>

      {/* Manage my booking — only shown for confirmed bookings */}
      {isConfirmed && !cancelSuccess && (
        <div className="bg-white rounded-novel p-6 shadow-novel space-y-4">
          <h2 className="font-marker text-xl text-ink">{t("bookingStatus.manage.title")}</h2>
          <p className="font-hand text-sm text-ink-soft">{t("bookingStatus.manage.deadline")}</p>
          {manageError && (
            <p className="text-sm text-red-600 font-hand" role="alert">
              {manageError}
            </p>
          )}
          <div className="flex gap-3 flex-wrap">
            <button
              data-testid="reschedule-btn"
              onClick={() => { setManageError(null); setConfirmModal("reschedule"); }}
              className="px-4 py-2 rounded-novel border border-gray-300 text-sm font-sans text-ink hover:bg-cream-deep transition-colors"
            >
              {t("bookingStatus.manage.rescheduleCta")}
            </button>
            <button
              data-testid="cancel-btn"
              onClick={() => { setManageError(null); setConfirmModal("cancel"); }}
              className="px-4 py-2 rounded-novel border border-red-300 text-sm font-sans text-red-700 hover:bg-red-50 transition-colors"
            >
              {t("bookingStatus.manage.cancelCta")}
            </button>
          </div>
        </div>
      )}

      {/* Cancel success banner */}
      {cancelSuccess && (
        <div className="rounded-novel bg-green-50 border border-green-200 px-4 py-3 text-sm text-green-800 font-sans">
          {t("bookingStatus.manage.cancelSuccess")}
        </div>
      )}

      <ButtonLink to="/home" variant="ghost" size="sm">
        ← {t("bookingStatus.back")}
      </ButtonLink>

      {/* Confirmation modal — cancel or reschedule */}
      {confirmModal && (
        <div
          className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 px-4"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget && !isSubmitting) setConfirmModal(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="manage-modal-title"
            className="bg-white rounded-novel-lg p-6 max-w-sm w-full shadow-novel space-y-4"
          >
            <h3 id="manage-modal-title" className="font-marker text-xl text-ink">
              {confirmModal === "cancel"
                ? t("bookingStatus.manage.cancelConfirmTitle")
                : t("bookingStatus.manage.rescheduleConfirmTitle")}
            </h3>
            <p className="font-hand text-sm text-ink-soft">
              {confirmModal === "cancel"
                ? t("bookingStatus.manage.cancelConfirmBody")
                : t("bookingStatus.manage.rescheduleConfirmBody")}
            </p>
            <div className="flex gap-3 flex-wrap justify-end">
              <button
                onClick={() => { if (!isSubmitting) setConfirmModal(null); }}
                disabled={isSubmitting}
                className="px-4 py-2 rounded-novel text-sm font-sans text-ink-soft hover:bg-cream-deep transition-colors disabled:opacity-50"
              >
                {t("bookingStatus.manage.confirmBack")}
              </button>
              <button
                data-testid="modal-confirm-btn"
                onClick={() => { void handleManageConfirm(); }}
                disabled={isSubmitting}
                className="px-4 py-2 rounded-novel bg-violet-600 text-white text-sm font-sans hover:bg-violet-700 transition-colors disabled:opacity-50"
              >
                {isSubmitting
                  ? t("bookingStatus.manage.cancelling")
                  : confirmModal === "cancel"
                  ? t("bookingStatus.manage.cancelConfirmCta")
                  : t("bookingStatus.manage.rescheduleConfirmCta")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between items-center">
      <span className="text-sm font-medium text-ink-soft">{label}</span>
      <span className="font-sans text-ink">{value}</span>
    </div>
  );
}

/**
 * Payment confirmation panel (J3, spec D4) — shown after Stripe hosted Checkout
 * redirects back with ?payment=success. Surfaces the paid service fee from the
 * locked SERVICE_FEE_EUR constants (@novel/shared) keyed by the booking type,
 * formatted the same way PricingCards does, so the confirmation can never drift
 * from what Stripe actually charged.
 */
function PaymentSuccessPanel({
  bookingType,
  onDismiss,
}: {
  bookingType: string;
  onDismiss: () => void;
}) {
  const { t, i18n } = useTranslation();
  const fee =
    bookingType in SERVICE_FEE_EUR
      ? SERVICE_FEE_EUR[bookingType as keyof typeof SERVICE_FEE_EUR]
      : null;
  const fmt = new Intl.NumberFormat(i18n.language === "nl" ? "nl-BE" : "en-GB", {
    style: "currency",
    currency: "EUR",
  });

  return (
    <Card
      variant="gradient-border"
      padding="md"
      data-testid="payment-success-panel"
      role="status"
      className="space-y-3"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2 text-magenta-deep">
          <Sparkle size={20} />
          <h2 className="font-marker text-xl text-ink">{t("payment.confirmedTitle")}</h2>
        </div>
        <button
          type="button"
          data-testid="payment-success-dismiss"
          onClick={onDismiss}
          aria-label={t("payment.confirmedDismiss")}
          className="shrink-0 rounded-novel px-2 py-1 text-sm font-sans text-ink-soft hover:bg-cream-deep transition-colors"
        >
          ✕
        </button>
      </div>
      {fee != null && (
        <p className="font-sans text-sm text-ink">
          {t("payment.confirmedFee", { fee: fmt.format(fee) })}
        </p>
      )}
      <p className="font-hand text-ink-soft">{t("payment.confirmedNext")}</p>
      <Button variant="secondary" size="sm" onClick={onDismiss}>
        {t("payment.confirmedDismiss")}
      </Button>
    </Card>
  );
}

/**
 * Payment retry panel (J3, spec D4) — shown after ?payment=cancelled. Reassures
 * that nothing was charged and re-invokes the same `/billing/checkout` initiation
 * the booking flow uses (redirect back to Stripe hosted Checkout).
 */
function PaymentRetryPanel({
  onRetry,
  onDismiss,
  pending,
  error,
}: {
  onRetry: () => void;
  onDismiss: () => void;
  pending: boolean;
  error: boolean;
}) {
  const { t } = useTranslation();

  return (
    <Card padding="md" data-testid="payment-cancelled-panel" className="space-y-3">
      <h2 className="font-marker text-xl text-ink">{t("payment.cancelledTitle")}</h2>
      <p className="font-hand text-ink-soft">{t("payment.cancelledBody")}</p>
      {error && (
        <p className="text-sm text-violet-700 bg-violet-50 rounded-novel px-3 py-2" role="alert">
          {t("payment.error")}
        </p>
      )}
      <div className="flex gap-3 flex-wrap">
        <Button
          variant="primary"
          size="sm"
          loading={pending}
          onClick={onRetry}
          data-testid="payment-retry-btn"
        >
          {t("payment.retryCta")}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={onDismiss}
          data-testid="payment-retry-later"
        >
          {t("payment.retryLater")}
        </Button>
      </div>
    </Card>
  );
}

const SLOT_ICONS: Record<string, string> = { activity: "✶", restaurant: "✦" };

function DayOfRevealSection({
  slots,
  fallbackVenue,
}: {
  slots?: RevealSlot[] | null;
  fallbackVenue?: { name: string; address: string } | null;
}) {
  const { t } = useTranslation();

  const items: RevealSlot[] =
    slots && slots.length > 0
      ? slots
      : fallbackVenue
        ? [{ slotType: "activity", venueName: fallbackVenue.name, venueAddress: fallbackVenue.address }]
        : [];

  if (items.length === 0) return null;

  return (
    <div
      data-testid="day-of-reveal"
      className="rounded-novel-lg overflow-hidden shadow-novel-long"
      style={{ background: "var(--novel-gradient-02)" }}
    >
      <div className="px-6 pt-6 pb-3 text-center">
        <p className="font-marker text-2xl text-ink">{t("bookingStatus.reveal.heading")}</p>
        <p className="font-hand text-sm text-ink-soft mt-1">{t("bookingStatus.reveal.subheading")}</p>
      </div>
      <div className="px-4 pb-6 space-y-3">
        {items.map((item, idx) => {
          const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
            `${item.venueName}, ${item.venueAddress}`
          )}`;
          const icon = SLOT_ICONS[item.slotType] ?? "✦";
          const labelKey =
            item.slotType === "restaurant"
              ? "bookingStatus.reveal.restaurant"
              : "bookingStatus.reveal.activity";

          return (
            <div
              key={idx}
              className="bg-cream rounded-novel p-4 motion-safe:animate-[novel-stop-pop_0.5s_ease-out]"
            >
              <div className="flex items-center gap-2 mb-2">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-magenta text-ink text-sm font-marker">
                  {icon}
                </span>
                <span className="font-hand text-xs text-ink-soft tracking-wide">
                  {t(labelKey)}
                </span>
              </div>
              <p className="font-sans font-semibold text-ink">{item.venueName}</p>
              <p className="font-hand text-sm text-ink-soft mt-0.5">{item.venueAddress}</p>
              {item.arrivalTime && (
                <p className="font-hand text-sm text-ink-soft mt-0.5">
                  {t("bookingStatus.reveal.arrivalLabel")} {item.arrivalTime}
                </p>
              )}
              <a
                href={mapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={t("bookingStatus.reveal.mapAriaLabel", { venue: item.venueName })}
                className="inline-flex items-center gap-1 mt-2 text-sm font-sans text-violet-600 hover:text-violet-800 transition-colors underline-offset-2 hover:underline"
              >
                {t("bookingStatus.reveal.directions")} →
              </a>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Layout-matched skeleton for the realtime status read (useBookingStatus.isLoading).
 * Mirrors the loaded page 1:1 — header row, timeline hero, details card — so the
 * swap-in causes no layout shift (CLS). Deliberately renders NO real heading text:
 * the page title only appears once data lands, which the E2E loading contract relies
 * on (status role visible, title hidden until loaded).
 */
function BookingStatusSkeleton() {
  const { t } = useTranslation();
  return (
    <div
      className="max-w-xl mx-auto px-4 py-10 space-y-8"
      role="status"
      aria-label={t("common.loading")}
    >
      {/* Header: title + status tag */}
      <div className="flex items-center justify-between">
        <Skeleton className="h-9 w-44" />
        <Skeleton radius="full" className="h-7 w-24" />
      </div>

      {/* Timeline hero box (placeholders sit on cream-deep, so lighten them). */}
      <div className="rounded-novel-lg bg-cream-deep p-8 flex flex-col items-center gap-6">
        <Skeleton radius="full" className="h-20 w-20 bg-white/60" />
        <div className="w-full flex flex-col items-center gap-2">
          <Skeleton className="h-6 w-3/5 bg-white/60" />
          <Skeleton className="h-4 w-2/5 bg-white/60" />
        </div>
      </div>

      {/* Details card — four label/value rows. */}
      <div className="bg-white rounded-novel p-6 shadow-novel space-y-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="flex justify-between items-center">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-4 w-28" />
          </div>
        ))}
      </div>

      {/* Back link. */}
      <Skeleton radius="full" className="h-8 w-32" />
    </div>
  );
}
