import React from "react";
import { useTranslation } from "react-i18next";
import { Skeleton } from "./Skeleton";

/** Single skeleton card mirroring the ThemeCard layout (w-64, rounded-novel-lg). */
function ThemeCardSkeleton() {
  return (
    <div
      aria-hidden="true"
      className="flex-none w-64 bg-white rounded-novel-lg overflow-hidden shadow-novel"
    >
      {/* Vibe art area */}
      <Skeleton radius="sm" className="h-48 w-full rounded-none" />
      {/* Theme title + tagline */}
      <div className="px-4 pt-3 space-y-2">
        <Skeleton radius="sm" className="h-6 w-32" />
        <Skeleton radius="sm" className="h-3.5 w-44" />
      </div>
      {/* Meta row */}
      <div className="px-4 pt-2 pb-3 flex items-center justify-between">
        <Skeleton radius="sm" className="h-3 w-24" />
        <Skeleton radius="sm" className="h-4 w-12" />
      </div>
      {/* Divider */}
      <div className="mx-4 border-t border-cream-deep" aria-hidden="true" />
      {/* CTA button */}
      <div className="p-4 pt-3">
        <Skeleton radius="full" className="h-9 w-full" />
      </div>
    </div>
  );
}

/**
 * Mystery-styled loading skeleton for the BrowsePage card grid.
 * Renders 5 placeholder cards (one per canonical vibe) that mirror the
 * ThemeCard layout so swapping in real data causes no jarring layout shift.
 */
export function BrowsePageSkeleton() {
  const { t } = useTranslation();
  return (
    <div
      role="status"
      aria-label={t("browse.loadingLabel")}
      className="flex flex-wrap gap-6 justify-center sm:justify-start"
    >
      {Array.from({ length: 5 }, (_, i) => (
        <ThemeCardSkeleton key={i} />
      ))}
      <span className="sr-only">{t("browse.loadingLabel")}</span>
    </div>
  );
}
