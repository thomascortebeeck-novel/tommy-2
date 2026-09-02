import React from "react";
import { useTranslation } from "react-i18next";
import { Skeleton } from "../ui/Skeleton";

/** Single skeleton row mirroring an admin queue table row. */
function AdminQueueRow() {
  return (
    <tr aria-hidden="true" className="border-b border-cream-deep">
      <td className="px-4 py-3">
        <Skeleton radius="sm" className="h-4 w-10" />
      </td>
      <td className="px-4 py-3">
        <Skeleton radius="sm" className="h-4 w-24" />
      </td>
      <td className="px-4 py-3">
        <Skeleton radius="sm" className="h-4 w-20" />
      </td>
      <td className="px-4 py-3">
        <Skeleton radius="sm" className="h-4 w-14" />
      </td>
      <td className="px-4 py-3">
        <Skeleton radius="full" className="h-5 w-20" />
      </td>
      <td className="px-4 py-3">
        <Skeleton radius="full" className="h-7 w-20" />
      </td>
      <td className="px-4 py-3">
        <Skeleton radius="sm" className="h-7 w-10" />
      </td>
    </tr>
  );
}

/**
 * Skeleton for the admin bookings approval queue table.
 * Mirrors the real table header + N placeholder rows.
 */
export function AdminQueueSkeleton({ rows = 5 }: { rows?: number }) {
  const { t } = useTranslation();
  return (
    <div
      role="status"
      aria-label={t("admin.loadingQueue")}
      className="overflow-x-auto rounded-novel shadow-novel"
    >
      <table className="w-full bg-white text-sm">
        <thead className="bg-cream-deep">
          <tr>
            {(["booking", "user", "date", "type", "status", "actions"] as const).map((col) => (
              <th
                key={col}
                className="px-4 py-3 text-left font-semibold text-ink-soft capitalize"
              >
                {t(`admin.${col}`)}
              </th>
            ))}
            <th className="px-4 py-3 sr-only">{t("admin.openDetail")}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-cream-deep">
          {Array.from({ length: rows }, (_, i) => (
            <AdminQueueRow key={i} />
          ))}
        </tbody>
      </table>
      <span className="sr-only">{t("admin.loadingQueue")}</span>
    </div>
  );
}

/**
 * Skeleton for the admin booking detail side-panel.
 * A few stacked lines that mirror the field labels + values layout.
 */
export function AdminDetailSkeleton() {
  const { t } = useTranslation();
  return (
    <div
      role="status"
      aria-label={t("admin.loadingDetail")}
      className="p-4 space-y-4"
    >
      <div className="grid grid-cols-2 gap-x-6 gap-y-3">
        <Skeleton radius="sm" className="h-4 w-36" />
        <Skeleton radius="sm" className="h-4 w-24" />
        <Skeleton radius="sm" className="h-4 w-28" />
        <Skeleton radius="sm" className="h-4 w-32" />
        <Skeleton radius="sm" className="h-4 w-20" />
        <Skeleton radius="sm" className="h-4 w-20" />
      </div>
      <div className="space-y-2 pt-2">
        <Skeleton radius="sm" className="h-3 w-16" />
        <Skeleton radius="sm" className="h-2 w-full" />
        <Skeleton radius="sm" className="h-2 w-full" />
        <Skeleton radius="sm" className="h-2 w-3/4" />
      </div>
      <span className="sr-only">{t("admin.loadingDetail")}</span>
    </div>
  );
}
