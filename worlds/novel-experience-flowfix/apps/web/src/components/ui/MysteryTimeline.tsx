import React, { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Sparkle } from "./Sparkle";
import { usePrefersReducedMotion } from "../../lib/hooks/usePrefersReducedMotion";
import type { BookingStatus } from "@novel/shared";

/**
 * The locked "Mystery" timeline (PRD §9 / DESIGN-TARGET). A phone-style card with
 * the fixed evening arc Activity → Restaurant. Each stop starts blurred behind a
 * magenta `?` and progressively un-blurs as the 10-state machine advances toward
 * `day_of`.
 *
 * Locked mystery rule: this card NEVER surfaces a venue. What "reveals" is only the
 * generic category of each stop — the specific venue stays hidden until `day_of`
 * and is rendered (once) by the details card, never here.
 */

const STOPS = [
  { key: "activity", icon: "✶" },
  { key: "restaurant", icon: "✦" },
] as const;

/** How many of the two stops have un-blurred for a given status. */
function revealedCount(status: BookingStatus | undefined): number {
  switch (status) {
    case "matching":
    case "awaiting_approval":
      return 1;
    case "approved":
    case "contacting":
    case "confirmed":
    case "day_of":
    case "completed":
      return 2;
    // queued, no_availability, cancelled, and preview (undefined) → all locked
    default:
      return 0;
  }
}

/** Stagger between each decorative stop un-blurring once the card scrolls in. */
const REVEAL_STEP_MS = 520;

/**
 * A live form-preview stop (booking form only). `label` is the user's pick —
 * a category / food-type label or the theme preset's name; null keeps the stop
 * sealed (blurred generic kind label). Mystery-safe by construction: picks are
 * taxon names, never venues.
 */
export interface TimelinePreviewStop {
  kind: "activity" | "restaurant";
  label: string | null;
  /** Small hand-written line under the label once revealed (e.g. the kind). */
  hint?: string | undefined;
}

interface MysteryTimelineProps {
  /** Omit for a preview (all stops locked) on the booking form. */
  status?: BookingStatus;
  /**
   * Live booking-form mode: mirror the form's current picks. Overrides the
   * status-driven arc — one entry per slot under edit, revealed iff picked.
   */
  stops?: TimelinePreviewStop[];
  /**
   * Decorative hero mode: ignore booking state and stage a scroll-triggered
   * un-blur of all four stops once the card enters the viewport. Purely
   * ornamental mystery — it surfaces only the generic stop categories, never
   * real venue data. Falls back to the fully-revealed static state (no staging,
   * no animation) under `prefers-reduced-motion`.
   */
  revealOnView?: boolean;
  className?: string;
}

export function MysteryTimeline({
  status,
  stops,
  revealOnView = false,
  className = "",
}: MysteryTimelineProps) {
  const { t } = useTranslation();
  const prefersReducedMotion = usePrefersReducedMotion();

  // Decorative reveal (hero) is driven by scroll; the status surfaces stay driven
  // by the 10-state booking machine.
  const [decorativeRevealed, setDecorativeRevealed] = useState(0);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!revealOnView) return;
    // Reduced motion (or no IntersectionObserver, e.g. jsdom): skip the staging
    // and jump straight to the final static state — every stop revealed.
    if (prefersReducedMotion || typeof IntersectionObserver === "undefined") {
      setDecorativeRevealed(STOPS.length);
      return;
    }
    const el = rootRef.current;
    if (!el) return;

    const timers: ReturnType<typeof setTimeout>[] = [];
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        observer.disconnect();
        // Un-blur the stops one at a time, ~520ms apart, in evening order.
        for (let i = 1; i <= STOPS.length; i++) {
          timers.push(setTimeout(() => setDecorativeRevealed(i), i * REVEAL_STEP_MS));
        }
      },
      { threshold: 0.4 }
    );
    observer.observe(el);

    return () => {
      observer.disconnect();
      timers.forEach(clearTimeout);
    };
  }, [revealOnView, prefersReducedMotion]);

  const revealed = revealOnView ? decorativeRevealed : revealedCount(status);
  const isDayOf = status === "day_of" || status === "completed";
  const isFailed = status === "no_availability" || status === "cancelled";
  const isConfirmed = status === "confirmed";

  // One unified item list: live form-preview stops when provided, otherwise
  // the fixed activity → restaurant arc driven by the booking state machine.
  const items = stops
    ? stops.map((stop, i) => ({
        key: `${stop.kind}-${i}`,
        icon: stop.kind === "activity" ? "✶" : "✦",
        isOpen: stop.label !== null,
        label: stop.label ?? t(`bookingStatus.timeline.${stop.kind}`),
        hint: stop.label !== null && stop.hint ? stop.hint : undefined,
      }))
    : STOPS.map((stop, i) => ({
        key: stop.key,
        icon: stop.icon,
        isOpen: i < revealed,
        label: t(`bookingStatus.timeline.${stop.key}`),
        hint: undefined as string | undefined,
      }));
  const fullyRevealed = items.length > 0 && items.every((item) => item.isOpen);

  return (
    <div
      ref={rootRef}
      data-testid="mystery-timeline"
      className={["flex flex-col items-center", className].join(" ")}
      role="group"
      aria-label={t("timeline.wrapperAriaLabel")}
    >
      {/* Phone frame */}
      <div
        className="w-[260px] rounded-[2.4rem] p-2.5 shadow-novel-long"
        style={{ background: "var(--novel-gradient-02)" }}
      >
        <div className="relative rounded-[1.9rem] bg-cream px-5 pt-7 pb-6">
          {/* Notch */}
          <span className="absolute top-3 left-1/2 -translate-x-1/2 h-1.5 w-12 rounded-full bg-ink/15" />

          <p className="relative font-marker text-lg text-ink text-center mb-5">
            {t("bookingStatus.timeline.heading")}
            {/* The one rare gold accent (gold lives ONLY as a sparkle — never a
                surface — per DESIGN-TARGET): twinkles in once the whole arc is
                revealed. */}
            {fullyRevealed && (
              <Sparkle
                size={12}
                color="var(--novel-gold)"
                className="absolute -top-1 -right-1 motion-safe:animate-[novel-twinkle_2.8s_ease-in-out_infinite]"
              />
            )}
          </p>

          <div className="relative">
            {/* Connector line — sibling of ol to satisfy valid list content */}
            <span className="absolute left-[18px] top-3 bottom-3 w-px bg-cream-deep" />
          <ol className="space-y-5">
            {items.map((stop, i) => {
              const isOpen = stop.isOpen;
              return (
                <li
                  key={stop.key}
                  className="relative flex items-center gap-3"
                  aria-label={!isOpen ? t("timeline.lockedStopAriaLabel") : undefined}
                >
                  {/* Node badge. Locked stops gently breathe (staggered) so the
                      `?` teases; the moment a stop opens its badge pops in once.
                      Both motions are motion-safe gated. */}
                  <span
                    className={[
                      "relative z-10 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-marker motion-safe:transition-colors",
                      // text-ink on the magenta badge clears AA contrast; white
                      // on this token does not (WCAG 1.4.3).
                      isOpen
                        ? "bg-magenta text-ink shadow-novel motion-safe:animate-[novel-stop-pop_0.5s_ease-out]"
                        : "text-ink motion-safe:animate-[novel-mystery-pulse_2.6s_ease-in-out_infinite]",
                    ].join(" ")}
                    style={
                      isOpen
                        ? undefined
                        : {
                            background: "var(--novel-magenta)",
                            // Stagger the breath so the four locked stops feel
                            // alive rather than pulsing in lockstep.
                            animationDelay: `${i * 0.35}s`,
                          }
                    }
                  >
                    {isOpen ? stop.icon : "?"}
                  </span>

                  {/* Label + detail */}
                  <span className="flex flex-col leading-tight">
                    <span
                      className={[
                        // Locked stops are obscured by blur alone (not low opacity):
                        // blur keeps the name a surprise while the text itself stays
                        // AA-contrast for low-vision users (WCAG 1.4.3).
                        "font-sans text-sm font-medium text-ink motion-safe:transition-[filter,opacity] motion-safe:duration-500",
                      ].join(" ")}
                      style={isOpen ? undefined : { filter: "blur(4px)" }}
                    >
                      {stop.label}
                    </span>
                    <span className="font-hand text-xs text-ink-soft">
                      {stop.hint ??
                        (isDayOf
                          ? t("bookingStatus.timeline.revealedHint")
                          : isOpen
                            ? t("bookingStatus.timeline.lockedIn")
                            : t("bookingStatus.timeline.surprise"))}
                    </span>
                  </span>
                </li>
              );
            })}
          </ol>
          </div>

        </div>
      </div>

      {/* Caption under the phone */}
      <p className="mt-4 flex items-center justify-center gap-1.5 font-hand text-sm text-ink-soft text-center max-w-[260px]">
        {isConfirmed ? (
          <>
            {/* Live-indicator dot: softly pulsing ripple for the "locked in, on the
                way" confirmed state. box-shadow ripple only (GPU-composited),
                motion-safe gated so reduced-motion gets a still dot. */}
            <span
              className="h-2 w-2 shrink-0 rounded-full bg-periwinkle motion-safe:animate-[novel-live-pulse_1.8s_ease-in-out_infinite]"
              aria-hidden="true"
              data-testid="timeline-live-dot"
            />
            {t("bookingStatus.timeline.confirmedHint")}
          </>
        ) : (
          <>
            <Sparkle size={14} color="var(--novel-magenta)" />
            {isDayOf
              ? t("bookingStatus.timeline.allSet")
              : isFailed
                ? t("bookingStatus.timeline.noReveal")
                : t("bookingStatus.timeline.revealHint")}
          </>
        )}
      </p>
    </div>
  );
}
