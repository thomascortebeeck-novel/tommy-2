import React, { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { notifyCritical } from "../../lib/notify";
import { Button } from "./Button";
import { Tag } from "./Tag";
import { QueryError } from "./QueryError";
import { Skeleton } from "./Skeleton";

// ─── Types ────────────────────────────────────────────────────────────────────
// One open restriction conflict raised by the worker when a partner/user edit
// made an already-matched, confirmed booking non-compliant (revalidation §5).

interface ComplianceFlag {
  id: number;
  booking_id: number;
  slot_id: number;
  entity_type: string;
  entity_id: number;
  venue_name: string | null;
  reasons: string[];
  trigger: string;
  detected_at: string;
  user_id: number | null;
  user_email: string | null;
  booking_date: string;
  booking_status: string;
}

/** Detected/booking timestamps → a short human date in the active locale. */
function formatDate(iso: string, lang: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat(lang === "nl" ? "nl-BE" : "en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(d);
}

// ─── Compliance tab ─────────────────────────────────────────────────────────
// Lists open conflicts with the failing reasons and a "Mark resolved" action.
// Re-match itself is the existing booking flow (not rebuilt here) — resolving a
// flag records that ops handled it (re-matched or contacted the couple).

export function ComplianceTab() {
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();

  const listQuery = useQuery<{ flags: ComplianceFlag[] }>({
    queryKey: ["admin", "compliance-flags"],
    queryFn: () =>
      api.get<{ flags: ComplianceFlag[] }>("/admin/compliance-flags?status=open"),
  });

  const resolveMutation = useMutation<unknown, Error, number>({
    mutationFn: (id) => api.patch(`/admin/compliance-flags/${id}/resolve`, {}),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["admin", "compliance-flags"] });
    },
    onError: () => {
      notifyCritical(
        "admin/compliance-resolve",
        "Failed to resolve a compliance flag",
      );
    },
  });

  useEffect(() => {
    if (listQuery.isError)
      notifyCritical("admin/compliance-flags", "Failed to load compliance flags");
  }, [listQuery.isError]);

  if (listQuery.isLoading) {
    return (
      <div
        role="status"
        aria-label={t("common.loading")}
        className="space-y-2 py-4"
      >
        {Array.from({ length: 3 }, (_, i) => (
          <Skeleton key={i} radius="md" className="h-20 w-full" />
        ))}
      </div>
    );
  }

  if (listQuery.isError) {
    return <QueryError onRetry={() => void listQuery.refetch()} />;
  }

  const flags = listQuery.data?.flags ?? [];

  if (flags.length === 0) {
    return (
      <div className="py-20 flex flex-col items-center gap-3">
        <span className="font-marker text-2xl text-ink-soft/40">novel?</span>
        <p className="font-hand text-ink-soft text-lg">
          {t("admin.compliance.empty")}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3" data-testid="compliance-list">
      <p className="text-xs text-ink-soft/70">{t("admin.compliance.intro")}</p>
      <ul role="list" className="space-y-3">
        {flags.map((flag) => (
          <li
            key={flag.id}
            data-testid={`compliance-flag-${flag.id}`}
            className="rounded-novel border border-cream-deep bg-white shadow-novel px-4 py-3"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-ink">
                    #{flag.booking_id}
                  </span>
                  <span className="text-ink-soft text-sm">·</span>
                  <span className="text-sm text-ink-soft">
                    {formatDate(flag.booking_date, i18n.language)}
                  </span>
                  <span className="text-ink-soft text-sm">·</span>
                  <span className="text-sm text-ink">
                    {flag.venue_name ??
                      `${flag.entity_type} #${flag.entity_id}`}
                  </span>
                  <Tag>
                    {flag.trigger === "user"
                      ? t("admin.compliance.triggerUser")
                      : t("admin.compliance.triggerVenue")}
                  </Tag>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs uppercase tracking-wide text-ink-soft/60">
                    {t("admin.compliance.reasons")}:
                  </span>
                  {flag.reasons.map((reason, i) => (
                    <Tag key={`${flag.id}-${i}`} className="text-xs">
                      {reason}
                    </Tag>
                  ))}
                </div>

                <p className="text-xs text-ink-soft/60">
                  {t("admin.compliance.detectedAt")}:{" "}
                  {formatDate(flag.detected_at, i18n.language)}
                  {flag.user_email ? ` · ${flag.user_email}` : ""}
                </p>
              </div>

              <Button
                variant="primary"
                size="sm"
                loading={resolveMutation.isPending}
                data-testid={`resolve-flag-${flag.id}`}
                onClick={() => resolveMutation.mutate(flag.id)}
              >
                {t("admin.compliance.resolve")}
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
