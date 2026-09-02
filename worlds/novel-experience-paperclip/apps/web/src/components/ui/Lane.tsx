import React, { useRef, useCallback, useState, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { focusRing } from "./styles";

interface LaneProps {
  title: string;
  /** Optional glyph shown before the title (activity / restaurant / theme). */
  icon?: React.ReactNode;
  "data-testid"?: string;
  children?: React.ReactNode;
  isEmpty?: boolean;
  isLoading?: boolean;
}

const SCROLL_BY = 288;

/**
 * Horizontally scrollable swim-lane row.
 * - Snap-scroll on mobile (touch/trackpad), arrow buttons on desktop (md+).
 * - Arrow visibility tracks actual scroll room via ResizeObserver + scroll listener.
 * - Keyboard: ArrowLeft/Right scroll the row; focus ring is reduced-motion safe.
 * - prefers-reduced-motion: omits `scroll-smooth` so the scroll is instant.
 */
export function Lane({
  title,
  icon,
  children,
  isEmpty,
  isLoading,
  "data-testid": testId,
}: LaneProps) {
  const { t } = useTranslation();
  const scrollRef = useRef<HTMLDivElement>(null);
  const [canLeft, setCanLeft] = useState(false);
  const [canRight, setCanRight] = useState(false);

  const updateArrows = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    setCanLeft(el.scrollLeft > 4);
    setCanRight(el.scrollLeft < el.scrollWidth - el.clientWidth - 4);
  }, []);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    updateArrows();
    el.addEventListener("scroll", updateArrows, { passive: true });
    const ro = new ResizeObserver(updateArrows);
    ro.observe(el);
    return () => {
      el.removeEventListener("scroll", updateArrows);
      ro.disconnect();
    };
  }, [updateArrows]);

  const scroll = useCallback((dir: -1 | 1) => {
    scrollRef.current?.scrollBy({ left: dir * SCROLL_BY, behavior: "smooth" });
  }, []);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        scroll(-1);
      }
      if (e.key === "ArrowRight") {
        e.preventDefault();
        scroll(1);
      }
    },
    [scroll],
  );

  const showArrows = canLeft || canRight;

  return (
    <section className="space-y-3" data-testid={testId}>
      <div className="flex items-center justify-between">
        <h2 className="flex items-center gap-2 font-display font-bold text-lg text-ink">
          {icon && (
            <span className="text-magenta-deep" aria-hidden="true">
              {icon}
            </span>
          )}
          {title}
        </h2>
        {showArrows && (
          <div className="hidden md:flex items-center gap-1" aria-hidden="true">
            <button
              type="button"
              onClick={() => scroll(-1)}
              disabled={!canLeft}
              tabIndex={-1}
              className={[
                // 44px minimum tap target (WCAG 2.5.5) — responsive.spec guards
                // this on every surface the lanes render on, incl. the landing.
                "w-11 h-11 rounded-full flex items-center justify-center text-lg leading-none",
                "border border-cream-deep",
                "text-ink-soft hover:text-ink hover:border-magenta",
                "disabled:opacity-30 disabled:cursor-not-allowed",
                "transition-colors",
                focusRing,
              ].join(" ")}
            >
              ‹
            </button>
            <button
              type="button"
              onClick={() => scroll(1)}
              disabled={!canRight}
              tabIndex={-1}
              className={[
                // 44px minimum tap target (WCAG 2.5.5) — responsive.spec guards
                // this on every surface the lanes render on, incl. the landing.
                "w-11 h-11 rounded-full flex items-center justify-center text-lg leading-none",
                "border border-cream-deep",
                "text-ink-soft hover:text-ink hover:border-magenta",
                "disabled:opacity-30 disabled:cursor-not-allowed",
                "transition-colors",
                focusRing,
              ].join(" ")}
            >
              ›
            </button>
          </div>
        )}
      </div>

      {isLoading ? (
        <div className="flex gap-4 overflow-hidden">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="flex-none w-56 h-52 rounded-novel-lg bg-cream-deep animate-pulse"
            />
          ))}
        </div>
      ) : isEmpty ? (
        <p className="font-hand text-ink-soft">{t("home.lanes.empty")}</p>
      ) : (
        <div
          ref={scrollRef}
          onKeyDown={handleKeyDown}
          tabIndex={0}
          role="region"
          aria-label={t("home.lanes.ariaLabel", { title })}
          className={[
            // group/lane lets card children dim their lane-mates on hover
            // (the "focus cards" effect) without extra JS.
            "group/lane",
            "flex gap-4",
            "overflow-x-auto no-scrollbar",
            "motion-safe:scroll-smooth",
            "snap-x snap-mandatory",
            "pb-2",
            focusRing,
          ].join(" ")}
        >
          {children}
        </div>
      )}
    </section>
  );
}
