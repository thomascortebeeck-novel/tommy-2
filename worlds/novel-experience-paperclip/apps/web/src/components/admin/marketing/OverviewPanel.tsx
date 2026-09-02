import React, { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../../lib/api";
import { notifyCritical } from "../../../lib/notify";
import { QueryError } from "../../ui/QueryError";
import { Skeleton } from "../../ui/Skeleton";

/**
 * Marketing Overview panel (Task 10, Part A). Two read-only tables sourced
 * from GET /admin/overview (Task 9): per-template pipeline/engagement counts,
 * and recent campaign runs. Bounce/open/click are computed client-side as
 * percentages from the raw counts the API returns — the API stays the single
 * source of truth for counts, the UI only does the division.
 */

interface TemplateOverviewRow {
  template_key: string;
  name: string;
  kind: string;
  channel: string;
  status: string;
  queued: number;
  sent: number;
  failed: number;
  suppressed: number;
  delivered: number;
  bounced: number;
  complained: number;
  opened: number;
  clicked: number;
  conversions: number;
  conversion_value: number;
}

/** Placeholder for a metric a channel does not report (push has no delivery /
 *  open / click analytics). Matches the "no base" marker pct() already returns. */
const NA = "—";

interface RunOverviewRow {
  id: number;
  automationName: string;
  startedAt: string;
  recipientCount: number;
  runStatus: string;
  sent: number;
  delivered: number;
  bounced: number;
  opened: number;
  clicked: number;
}

interface OverviewData {
  templates: TemplateOverviewRow[];
  runs: RunOverviewRow[];
}

function formatDateTime(iso: string): string {
  return new Intl.DateTimeFormat("nl-BE", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

/** Percentage of `num` over `denom`, one decimal place; "—" when there's no
 *  base to divide by (denom <= 0) — never divide by zero into a fake 0%. */
function pct(num: number, denom: number): string {
  if (denom <= 0) return "—";
  return `${Math.round((num / denom) * 1000) / 10}%`;
}

/** Conversion value as a EUR amount (e.g. "€ 78,50"). */
function formatEur(value: number): string {
  return new Intl.NumberFormat("nl-BE", { style: "currency", currency: "EUR" }).format(value);
}

function StatusChip({ status }: { status: string }) {
  const { t } = useTranslation();
  const cls =
    status === "active"
      ? "bg-green-100 text-green-700"
      : status === "archived"
        ? "bg-ink-soft/10 text-ink-soft"
        : "bg-cream-deep text-ink-soft";
  return (
    <span className={`rounded-novel-pill px-2 py-0.5 text-xs font-medium ${cls}`}>
      {t(`admin.marketing.status.${status}`)}
    </span>
  );
}

const NUM_TH = "px-3 py-2 text-right font-semibold text-ink-soft";
const TXT_TH = "px-3 py-2 text-left font-semibold text-ink-soft";
const NUM_TD = "px-3 py-2 text-right font-mono text-ink";

/** Open-rate column header — the metric is directional (opens undercount via
 *  image blocking + privacy proxies), so it carries a hint tooltip and a
 *  "directional" badge. Shared by BOTH the per-template and per-run tables so
 *  the caveat can't silently drift onto only one of them. */
function OpenRateHeader() {
  const { t } = useTranslation();
  return (
    <th className={NUM_TH}>
      <span className="inline-flex items-center gap-1 justify-end" title={t("admin.marketing.openRateHint")}>
        {t("admin.marketing.overview.col.openPct")}
        <span className="rounded bg-cream-deep px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-ink-soft">
          {t("admin.marketing.directionalBadge")}
        </span>
      </span>
    </th>
  );
}

export function OverviewPanel() {
  const { t } = useTranslation();
  const overviewQuery = useQuery<OverviewData>({
    queryKey: ["admin", "marketing", "overview"],
    queryFn: () => api.get<OverviewData>("/admin/overview"),
  });

  useEffect(() => {
    if (overviewQuery.isError) {
      notifyCritical("admin/marketing-overview-fetch", "Failed to load marketing overview");
    }
  }, [overviewQuery.isError]);

  if (overviewQuery.isLoading) {
    return (
      <div role="status" aria-label={t("common.loading")} className="space-y-2 py-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} radius="md" className="h-12 w-full" />
        ))}
      </div>
    );
  }

  if (overviewQuery.isError) {
    return <QueryError onRetry={() => void overviewQuery.refetch()} />;
  }

  const templates = overviewQuery.data?.templates ?? [];
  const runs = overviewQuery.data?.runs ?? [];

  if (templates.length === 0 && runs.length === 0) {
    return (
      <div className="py-16 flex flex-col items-center gap-3">
        <span className="font-marker text-2xl text-ink-soft/40">novel?</span>
        <p className="font-hand text-ink-soft text-lg">{t("admin.marketing.overview.empty")}</p>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <section aria-label={t("admin.marketing.overview.templatesTitle")} className="space-y-2">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-soft">
          {t("admin.marketing.overview.templatesTitle")}
        </h3>
        {templates.length === 0 ? (
          <p className="text-sm text-ink-soft">{t("admin.marketing.overview.empty")}</p>
        ) : (
          <div className="overflow-x-auto rounded-novel shadow-novel">
            <table className="w-full bg-white text-sm" data-testid="marketing-templates-overview-table">
              <thead className="bg-cream-deep">
                <tr>
                  <th className={TXT_TH}>{t("admin.marketing.overview.col.templateKey")}</th>
                  <th className={TXT_TH}>{t("admin.marketing.overview.col.name")}</th>
                  <th className={TXT_TH}>{t("admin.marketing.overview.col.kind")}</th>
                  <th className={TXT_TH}>{t("admin.marketing.overview.col.status")}</th>
                  <th className={NUM_TH}>{t("admin.marketing.overview.col.queued")}</th>
                  <th className={NUM_TH}>{t("admin.marketing.overview.col.sent")}</th>
                  <th className={NUM_TH}>{t("admin.marketing.overview.col.failed")}</th>
                  <th className={NUM_TH}>{t("admin.marketing.overview.col.suppressed")}</th>
                  <th className={NUM_TH}>{t("admin.marketing.overview.col.delivered")}</th>
                  <th className={NUM_TH}>{t("admin.marketing.overview.col.bouncedPct")}</th>
                  <OpenRateHeader />
                  <th className={NUM_TH}>{t("admin.marketing.overview.col.clickPct")}</th>
                  <th className={NUM_TH}>{t("admin.marketing.overview.col.conversions")}</th>
                  <th className={NUM_TH}>{t("admin.marketing.overview.col.conversionValue")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-cream-deep">
                {templates.map((tpl) => {
                  const deliveredOrSent = tpl.delivered || tpl.sent;
                  // Push reports only sent/failed — browsers give no delivery,
                  // open, or click signal — so those columns show a dash.
                  const isPush = tpl.channel === "push";
                  return (
                    <tr
                      key={tpl.template_key}
                      data-testid={`overview-template-${tpl.template_key}`}
                      className="hover:bg-cream transition-colors"
                    >
                      <td className="px-3 py-2 font-mono text-xs text-ink">{tpl.template_key}</td>
                      <td className="px-3 py-2 font-semibold text-ink">{tpl.name}</td>
                      <td className="px-3 py-2 text-ink-soft">{t(`admin.marketing.kind.${tpl.kind}`)}</td>
                      <td className="px-3 py-2">
                        <StatusChip status={tpl.status} />
                      </td>
                      <td className={NUM_TD}>{isPush ? NA : tpl.queued}</td>
                      <td className={NUM_TD}>{tpl.sent}</td>
                      <td className={NUM_TD}>{tpl.failed}</td>
                      <td className={NUM_TD}>{isPush ? NA : tpl.suppressed}</td>
                      <td className={NUM_TD}>{isPush ? NA : tpl.delivered}</td>
                      <td className={NUM_TD}>{isPush ? NA : pct(tpl.bounced, tpl.sent)}</td>
                      <td className={NUM_TD}>{isPush ? NA : pct(tpl.opened, deliveredOrSent)}</td>
                      <td className={NUM_TD}>{isPush ? NA : pct(tpl.clicked, deliveredOrSent)}</td>
                      <td className={NUM_TD} data-testid={`tpl-conv-${tpl.template_key}`}>{tpl.conversions}</td>
                      <td className={NUM_TD} data-testid={`tpl-conv-value-${tpl.template_key}`}>
                        {formatEur(tpl.conversion_value)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section aria-label={t("admin.marketing.overview.runsTitle")} className="space-y-2">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-soft">
          {t("admin.marketing.overview.runsTitle")}
        </h3>
        {runs.length === 0 ? (
          <p className="text-sm text-ink-soft">{t("admin.marketing.overview.runsEmpty")}</p>
        ) : (
          <div className="overflow-x-auto rounded-novel shadow-novel">
            <table className="w-full bg-white text-sm" data-testid="marketing-runs-overview-table">
              <thead className="bg-cream-deep">
                <tr>
                  <th className={TXT_TH}>{t("admin.marketing.overview.col.automation")}</th>
                  <th className={TXT_TH}>{t("admin.marketing.overview.col.startedAt")}</th>
                  <th className={TXT_TH}>{t("admin.marketing.overview.col.runStatus")}</th>
                  <th className={NUM_TH}>{t("admin.marketing.overview.col.recipients")}</th>
                  <th className={NUM_TH}>{t("admin.marketing.overview.col.sent")}</th>
                  <th className={NUM_TH}>{t("admin.marketing.overview.col.delivered")}</th>
                  <th className={NUM_TH}>{t("admin.marketing.overview.col.bouncedPct")}</th>
                  <OpenRateHeader />
                  <th className={NUM_TH}>{t("admin.marketing.overview.col.clickPct")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-cream-deep">
                {runs.map((run) => {
                  const deliveredOrSent = run.delivered || run.sent;
                  return (
                    <tr key={run.id} className="hover:bg-cream transition-colors">
                      <td className="px-3 py-2 font-semibold text-ink">{run.automationName}</td>
                      <td className="px-3 py-2 text-ink-soft whitespace-nowrap">{formatDateTime(run.startedAt)}</td>
                      <td className="px-3 py-2">
                        <span className="rounded-novel-pill bg-cream-deep px-2 py-0.5 text-xs font-medium text-ink-soft">
                          {t(`admin.marketing.overview.runStatus.${run.runStatus}`, run.runStatus)}
                        </span>
                      </td>
                      <td className={NUM_TD}>{run.recipientCount}</td>
                      <td className={NUM_TD}>{run.sent}</td>
                      <td className={NUM_TD}>{run.delivered}</td>
                      <td className={NUM_TD}>{pct(run.bounced, run.sent)}</td>
                      <td className={NUM_TD}>{pct(run.opened, deliveredOrSent)}</td>
                      <td className={NUM_TD}>{pct(run.clicked, deliveredOrSent)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
