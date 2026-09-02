import React from "react";
import { useTranslation } from "react-i18next";
import { Skeleton } from "./Skeleton";

/**
 * Mystery-styled page-level Suspense fallback. Mirrors the rough structure of a
 * typical page (eyebrow + headline + body blocks) so swapping in the real content
 * causes no jarring layout jump. Shimmer animation is gated behind
 * prefers-reduced-motion in index.css.
 */
export function PageSkeleton() {
  const { t } = useTranslation();
  return (
    <div
      role="status"
      aria-label={t("pageSkeleton.ariaLabel")}
      className="min-h-screen bg-cream px-4 pt-16 pb-12"
    >
      {/* Hero block */}
      <div className="mx-auto max-w-xl space-y-4">
        <Skeleton radius="full" className="h-5 w-32" />
        <Skeleton radius="md" className="h-14 w-full" />
        <Skeleton radius="md" className="h-4 w-3/4" />
        <Skeleton radius="md" className="h-4 w-1/2" />
        <Skeleton radius="full" className="mt-6 h-12 w-40" />
      </div>

      {/* Content cards */}
      <div className="mx-auto mt-16 max-w-xl space-y-4">
        <Skeleton radius="lg" className="h-32 w-full" />
        <Skeleton radius="lg" className="h-32 w-full" />
        <Skeleton radius="lg" className="h-32 w-full" />
      </div>

      <span className="sr-only">{t("pageSkeleton.ariaLabel")}</span>
    </div>
  );
}
