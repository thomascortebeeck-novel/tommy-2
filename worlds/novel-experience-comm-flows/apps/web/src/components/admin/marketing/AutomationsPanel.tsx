import React, { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { PHASE1_TRIGGERS } from "@novel/shared";
import { api } from "../../../lib/api";
import { notifyCritical } from "../../../lib/notify";
import { Button } from "../../ui/Button";
import { QueryError } from "../../ui/QueryError";
import { Skeleton } from "../../ui/Skeleton";
import {
  MarketingFilterBar,
  filterMarketingRows,
  DEFAULT_MARKETING_FILTER_STATE,
  type MarketingFilterState,
} from "./MarketingFilterBar";

/**
 * Automations panel (Task 10, Part B). Left = automation list with a quick
 * active/paused status toggle; right = create/edit form + (for an existing
 * automation) the "Run now" confirm flow and run history.
 *
 * Every automation created from this panel is `channel: "email"` — the brief
 * only asks for an "email template picker (non-archived templates only)"
 * with no channel selector, and Phase 1 of NOVA-310 only wired the email
 * enqueue pipeline for real (WhatsApp send stays the legacy fire-and-forget
 * path). `kind` and `triggerEvent` are immutable after create (not present in
 * AutomationUpdate server-side), so the editor only lets you change them
 * while creating — editing shows them read-only, mirroring how
 * EmailTemplatesPanel treats templateKey.
 */

interface AutomationListRow {
  id: number;
  name: string;
  kind: "triggered" | "adhoc";
  trigger_event: string | null;
  audience_id: number | null;
  channel: "whatsapp" | "email" | "push";
  template_id: string;
  status: "active" | "paused" | "archived";
  created_at: string;
  updated_at: string;
}

interface AudienceOption {
  id: number;
  name: string;
  estimated_size: number | null;
}

interface TemplateOption {
  id: number;
  template_key: string;
  name: string;
  status: "draft" | "active" | "archived";
  channel: "email" | "push";
}

interface CampaignRunRow {
  id: number;
  automation_id: number;
  automation_name: string;
  booking_id: number | null;
  recipient_count: number;
  run_status: "pending" | "running" | "done" | "failed";
  started_at: string;
  completed_at: string | null;
  summary: Record<string, number>;
  error_message: string | null;
}

interface RunResult {
  ok: boolean;
  runId: number;
  enqueued?: number;
  skipped?: number;
  recipientCount: number;
}

const INPUT =
  "w-full rounded-novel border border-cream-deep px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-periwinkle";

function formatDateTime(iso: string): string {
  return new Intl.DateTimeFormat("nl-BE", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

function AutomationStatusChip({ status }: { status: string }) {
  const { t } = useTranslation();
  const cls =
    status === "active"
      ? "bg-green-100 text-green-700"
      : status === "archived"
        ? "bg-ink-soft/10 text-ink-soft"
        : "bg-cream-deep text-ink-soft";
  return (
    <span className={`shrink-0 rounded-novel-pill px-2 py-0.5 text-xs font-medium ${cls}`}>
      {t(`admin.marketing.status.${status}`)}
    </span>
  );
}

const EMPTY_FORM = {
  name: "",
  kind: "adhoc" as "triggered" | "adhoc",
  channel: "email" as "email" | "push",
  triggerEvent: "" as string,
  audienceId: "" as string,
  templateId: "",
  status: "active" as "active" | "paused" | "archived",
};

type FormState = typeof EMPTY_FORM;

function rowToForm(row: AutomationListRow): FormState {
  return {
    name: row.name,
    kind: row.kind,
    // Legacy whatsapp automations are read-only for channel; the selector only
    // offers email | push, so surface those two and leave whatsapp untouched.
    channel: row.channel === "push" ? "push" : "email",
    triggerEvent: row.trigger_event ?? "",
    audienceId: row.audience_id != null ? String(row.audience_id) : "",
    templateId: row.template_id,
    status: row.status,
  };
}

function formToCreatePayload(f: FormState) {
  return {
    name: f.name.trim(),
    kind: f.kind,
    triggerEvent: f.kind === "triggered" ? f.triggerEvent : undefined,
    audienceId: f.kind === "adhoc" && f.audienceId ? Number(f.audienceId) : undefined,
    channel: f.channel,
    templateId: f.templateId,
  };
}

function formToUpdatePayload(f: FormState) {
  return {
    name: f.name.trim(),
    status: f.status,
    audienceId: f.kind === "adhoc" && f.audienceId ? Number(f.audienceId) : undefined,
    templateId: f.templateId || undefined,
    // kind is immutable, so f.kind reflects the existing automation. The trigger
    // event is editable for triggered automations (NOVA UX §4); omit it entirely
    // for adhoc ones (the API ignores it there anyway).
    triggerEvent: f.kind === "triggered" ? f.triggerEvent : undefined,
  };
}

/** Run-now confirm flow for an adhoc automation. The recipient count shown
 *  before enqueue is the audience's `estimatedSize` from GET
 *  /admin/audiences/:id (the same recompute AudiencesPanel's editor uses) — no
 *  separate dry-run endpoint exists, so it is labelled an estimate rather than
 *  presented as an exact pre-flight count. */
function RunPanel({
  automation,
  onNavigateToOverview,
}: {
  automation: AutomationListRow;
  onNavigateToOverview: () => void;
}) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [state, setState] = useState<"idle" | "confirming" | "done" | "error">("idle");
  const [runResult, setRunResult] = useState<RunResult | null>(null);

  const estimateQuery = useQuery<{ estimatedSize: number }>({
    queryKey: ["admin", "marketing", "audiences", automation.audience_id],
    queryFn: () => api.get<{ estimatedSize: number }>(`/admin/audiences/${automation.audience_id}`),
    enabled: state === "confirming" && automation.audience_id != null,
  });

  const runMutation = useMutation<RunResult, Error, void>({
    mutationFn: () => api.post<RunResult>(`/admin/automations/${automation.id}/run`, {}),
    onSuccess: (res) => {
      setRunResult(res);
      setState("done");
      void qc.invalidateQueries({ queryKey: ["admin", "marketing", "campaign-runs"] });
    },
    onError: () => setState("error"),
  });

  if (automation.kind !== "adhoc") {
    return <p className="text-xs text-ink-soft">{t("admin.marketing.automations.run.triggeredHint")}</p>;
  }

  const canRun = automation.status === "active" && automation.audience_id != null;

  return (
    <div className="space-y-2" data-testid="run-panel">
      {state === "idle" && (
        <>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!canRun}
            data-testid="run-now-btn"
            onClick={() => setState("confirming")}
          >
            {t("admin.marketing.automations.run.button")}
          </Button>
          {!canRun && (
            <p className="text-xs text-ink-soft">
              {automation.audience_id == null
                ? t("admin.marketing.automations.run.noAudience")
                : t("admin.marketing.automations.run.disabledNotActive")}
            </p>
          )}
        </>
      )}

      {state === "confirming" && (
        <div
          role="alertdialog"
          aria-label={t("admin.marketing.automations.run.confirmTitle")}
          data-testid="run-confirm-dialog"
          className="space-y-2 rounded-novel border border-cream-deep bg-cream/60 p-3"
        >
          <p className="text-sm font-semibold text-ink">{t("admin.marketing.automations.run.confirmTitle")}</p>
          <p className="text-sm text-ink-soft" data-testid="run-estimate-text">
            {estimateQuery.isLoading
              ? t("admin.marketing.automations.run.estimateLoading")
              : estimateQuery.isError
                ? t("admin.marketing.automations.run.estimateUnknown")
                : t("admin.marketing.automations.run.confirmBody", {
                    count: estimateQuery.data?.estimatedSize ?? 0,
                  })}
          </p>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="primary"
              size="sm"
              loading={runMutation.isPending}
              disabled={estimateQuery.isLoading}
              data-testid="run-confirm-btn"
              onClick={() => runMutation.mutate()}
            >
              {t("admin.marketing.automations.run.confirm")}
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => setState("idle")}>
              {t("admin.marketing.automations.run.cancel")}
            </Button>
          </div>
        </div>
      )}

      {state === "done" && runResult && (
        <div className="space-y-2 rounded-novel border border-cream-deep bg-cream/60 p-3" data-testid="run-done">
          <p className="text-sm text-green-700">
            {t("admin.marketing.automations.run.success", {
              enqueued: runResult.enqueued ?? runResult.recipientCount,
              skipped: runResult.skipped ?? 0,
            })}
          </p>
          <Button type="button" variant="secondary" size="sm" onClick={onNavigateToOverview}>
            {t("admin.marketing.automations.run.viewOverview")}
          </Button>
        </div>
      )}

      {state === "error" && (
        <p className="text-xs text-red-500">{t("admin.marketing.automations.run.error")}</p>
      )}
    </div>
  );
}

function RunHistoryTable({ automationId }: { automationId: number }) {
  const { t } = useTranslation();
  const runsQuery = useQuery<{ runs: CampaignRunRow[] }>({
    queryKey: ["admin", "marketing", "campaign-runs"],
    queryFn: () => api.get<{ runs: CampaignRunRow[] }>("/admin/campaign-runs"),
  });

  const runs = (runsQuery.data?.runs ?? []).filter((r) => r.automation_id === automationId);

  return (
    <div className="space-y-2">
      <p className="text-xs font-semibold uppercase tracking-wide text-ink-soft/70">
        {t("admin.marketing.automations.runHistory.title")}
      </p>
      {runsQuery.isLoading ? (
        <Skeleton radius="md" className="h-10 w-full" />
      ) : runs.length === 0 ? (
        <p className="text-sm text-ink-soft">{t("admin.marketing.automations.runHistory.empty")}</p>
      ) : (
        <div className="overflow-x-auto rounded-novel shadow-novel">
          <table className="w-full bg-white text-sm" data-testid="run-history-table">
            <thead className="bg-cream-deep">
              <tr>
                <th className="px-3 py-2 text-left font-semibold text-ink-soft">
                  {t("admin.marketing.automations.runHistory.col.startedAt")}
                </th>
                <th className="px-3 py-2 text-left font-semibold text-ink-soft">
                  {t("admin.marketing.automations.runHistory.col.status")}
                </th>
                <th className="px-3 py-2 text-right font-semibold text-ink-soft">
                  {t("admin.marketing.automations.runHistory.col.recipients")}
                </th>
                <th className="px-3 py-2 text-left font-semibold text-ink-soft">
                  {t("admin.marketing.automations.runHistory.col.summary")}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-cream-deep">
              {runs.map((run) => (
                <tr key={run.id}>
                  <td className="px-3 py-2 text-ink-soft whitespace-nowrap">{formatDateTime(run.started_at)}</td>
                  <td className="px-3 py-2">
                    <span className="rounded-novel-pill bg-cream-deep px-2 py-0.5 text-xs font-medium text-ink-soft">
                      {t(`admin.marketing.overview.runStatus.${run.run_status}`, run.run_status)}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-right font-mono text-ink">{run.recipient_count}</td>
                  <td className="px-3 py-2 text-ink-soft">
                    {run.error_message ? (
                      <span className="text-red-500">{run.error_message}</span>
                    ) : (
                      Object.entries(run.summary ?? {})
                        .map(([k, v]) => `${k}: ${v}`)
                        .join(", ") || "—"
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function AutomationEditor({
  automation,
  templates,
  audiences,
  onDone,
  onCancel,
  onNavigateToOverview,
}: {
  automation: AutomationListRow | null; // null = create
  templates: TemplateOption[];
  audiences: AudienceOption[];
  onDone: () => void;
  onCancel: () => void;
  onNavigateToOverview: () => void;
}) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const isEdit = automation !== null;
  const [form, setForm] = useState<FormState>(automation ? rowToForm(automation) : { ...EMPTY_FORM });
  const [feedback, setFeedback] = useState<{ msg: string; ok: boolean } | null>(null);
  // Tracks the post-save auto-close timer so it can be cancelled on unmount — without
  // this, reopening a different (or the same) automation within the 600ms window lets a
  // stale timer from a PRIOR save close the editor (and its Run Now panel) out from
  // under whatever is now open. Found via the browser proof: saving, then immediately
  // reopening to hit "Run now", got yanked closed by the earlier save's timer.
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
  }, []);

  const patch = (p: Partial<FormState>) => setForm((f) => ({ ...f, ...p }));

  const saveMutation = useMutation<{ id: number }, Error, void>({
    mutationFn: () =>
      isEdit
        ? api.patch<{ id: number }>(`/admin/automations/${automation!.id}`, formToUpdatePayload(form))
        : api.post<{ id: number }>("/admin/automations", formToCreatePayload(form)),
    onSuccess: () => {
      setFeedback({ msg: t("admin.marketing.automations.saved"), ok: true });
      void qc.invalidateQueries({ queryKey: ["admin", "marketing", "automations"] });
      closeTimerRef.current = setTimeout(onDone, 600);
    },
    onError: () => setFeedback({ msg: t("admin.marketing.automations.saveError"), ok: false }),
  });

  // Templates are channel-specific: an email automation can only pick an email
  // template, a push automation only a push template.
  const normChannel = (c: string): "email" | "push" => (c === "push" ? "push" : "email");
  const usableTemplates = templates.filter(
    (tpl) => tpl.status !== "archived" && normChannel(tpl.channel) === form.channel,
  );
  // whatsapp automations keep their legacy read-only template; email + push are editable.
  const canEditTemplate = !isEdit || automation!.channel === "email" || automation!.channel === "push";

  return (
    <div className="space-y-4">
      <form
        data-testid="automation-editor"
        className="space-y-4 rounded-novel bg-white p-4 shadow-novel"
        onSubmit={(e) => {
          e.preventDefault();
          setFeedback(null);
          saveMutation.mutate();
        }}
      >
        <label className="block text-sm">
          <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-ink-soft/70">
            {t("admin.marketing.automations.field.name")}
          </span>
          <input
            required
            className={INPUT}
            value={form.name}
            data-testid="automation-name-input"
            onChange={(e) => patch({ name: e.target.value })}
          />
        </label>

        <div className="space-y-1">
          <span className="block text-xs font-semibold uppercase tracking-wide text-ink-soft/70">
            {t("admin.marketing.automations.field.channel")}
          </span>
          {isEdit ? (
            <p className="text-sm text-ink">{t(`admin.marketing.channel.${form.channel}`)}</p>
          ) : (
            <select
              className={INPUT}
              value={form.channel}
              data-testid="automation-channel-select"
              onChange={(e) =>
                // Switching channel invalidates the picked template (channels don't share templates).
                patch({ channel: e.target.value as FormState["channel"], templateId: "" })
              }
            >
              <option value="email">{t("admin.marketing.channel.email")}</option>
              <option value="push">{t("admin.marketing.channel.push")}</option>
            </select>
          )}
        </div>

        <div className="space-y-1">
          <span className="block text-xs font-semibold uppercase tracking-wide text-ink-soft/70">
            {t("admin.marketing.automations.field.kind")}
          </span>
          {isEdit ? (
            <p className="text-sm text-ink">{t(`admin.marketing.automations.kind.${form.kind}`)}</p>
          ) : (
            <div className="flex gap-4">
              {(["adhoc", "triggered"] as const).map((k) => (
                <label key={k} className="flex items-center gap-1.5 text-sm">
                  <input
                    type="radio"
                    name="automation-kind"
                    checked={form.kind === k}
                    onChange={() => patch({ kind: k })}
                  />
                  {t(`admin.marketing.automations.kind.${k}`)}
                </label>
              ))}
            </div>
          )}
        </div>

        {form.kind === "triggered" ? (
          // Admin-selectable trigger on BOTH create and edit (email-UX §4): the
          // dropdown stays editable when editing and keeps the governance helper,
          // since the API accepts triggerEvent on update.
          <label className="block text-sm">
            <span className="mb-1 block text-xs text-ink-soft/70">
              {t("admin.marketing.automations.field.triggerEvent")}
            </span>
            <select
              required
              className={INPUT}
              value={form.triggerEvent}
              data-testid="automation-trigger-select"
              onChange={(e) => patch({ triggerEvent: e.target.value })}
            >
              <option value="">{t("admin.marketing.automations.field.selectOne")}</option>
              {PHASE1_TRIGGERS.map((ev) => (
                <option key={ev} value={ev}>
                  {t(`admin.marketing.automations.triggerEvent.${ev}`)}
                </option>
              ))}
            </select>
            <span className="mt-1 block text-xs text-ink-soft">
              {t("admin.marketing.automations.field.triggerEventHelp")}
            </span>
          </label>
        ) : (
          <label className="block text-sm">
            <span className="mb-1 block text-xs text-ink-soft/70">
              {t("admin.marketing.automations.field.audience")}
            </span>
            <select
              required
              className={INPUT}
              value={form.audienceId}
              data-testid="automation-audience-select"
              onChange={(e) => patch({ audienceId: e.target.value })}
            >
              <option value="">{t("admin.marketing.automations.field.selectOne")}</option>
              {audiences.map((aud) => (
                <option key={aud.id} value={aud.id}>
                  {aud.name}
                  {aud.estimated_size !== null ? ` (~${aud.estimated_size})` : ""}
                </option>
              ))}
            </select>
          </label>
        )}

        <label className="block text-sm">
          <span className="mb-1 block text-xs text-ink-soft/70">
            {t(
              form.channel === "push"
                ? "admin.marketing.automations.field.templatePush"
                : "admin.marketing.automations.field.template",
            )}
          </span>
          <select
            required
            disabled={!canEditTemplate}
            className={INPUT}
            value={form.templateId}
            data-testid="automation-template-select"
            onChange={(e) => patch({ templateId: e.target.value })}
          >
            <option value="">{t("admin.marketing.automations.field.selectOne")}</option>
            {usableTemplates.map((tpl) => (
              <option key={tpl.id} value={tpl.template_key}>
                {tpl.name}
              </option>
            ))}
          </select>
          {!canEditTemplate && (
            <span className="mt-1 block text-xs text-ink-soft">
              {t("admin.marketing.automations.field.templateNotEmail")}
            </span>
          )}
        </label>

        {isEdit && (
          <label className="block text-sm">
            <span className="mb-1 block text-xs text-ink-soft/70">
              {t("admin.marketing.automations.field.status")}
            </span>
            <select
              className={INPUT}
              value={form.status}
              onChange={(e) => patch({ status: e.target.value as FormState["status"] })}
            >
              <option value="active">{t("admin.marketing.status.active")}</option>
              <option value="paused">{t("admin.marketing.status.paused")}</option>
              <option value="archived">{t("admin.marketing.status.archived")}</option>
            </select>
          </label>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" variant="primary" size="sm" loading={saveMutation.isPending} data-testid="save-automation-btn">
            {t("admin.marketing.automations.save")}
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
            {t("admin.marketing.automations.cancel")}
          </Button>
          {feedback && (
            <p className={`text-xs ${feedback.ok ? "text-green-600" : "text-red-500"}`}>{feedback.msg}</p>
          )}
        </div>
      </form>

      {isEdit && (
        <div className="space-y-4 rounded-novel bg-white p-4 shadow-novel">
          <RunPanel automation={automation!} onNavigateToOverview={onNavigateToOverview} />
          <RunHistoryTable automationId={automation!.id} />
        </div>
      )}
    </div>
  );
}

export function AutomationsPanel({ onNavigateToOverview }: { onNavigateToOverview: () => void }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingAutomation, setEditingAutomation] = useState<AutomationListRow | null>(null);
  const [filters, setFilters] = useState<MarketingFilterState>(DEFAULT_MARKETING_FILTER_STATE);

  const listQuery = useQuery<{ automations: AutomationListRow[] }>({
    queryKey: ["admin", "marketing", "automations"],
    queryFn: () => api.get<{ automations: AutomationListRow[] }>("/admin/automations"),
  });

  const templatesQuery = useQuery<{ templates: TemplateOption[] }>({
    queryKey: ["admin", "marketing", "templates"],
    queryFn: () => api.get<{ templates: TemplateOption[] }>("/admin/templates"),
  });

  const audiencesQuery = useQuery<{ audiences: AudienceOption[] }>({
    queryKey: ["admin", "marketing", "audiences"],
    queryFn: () => api.get<{ audiences: AudienceOption[] }>("/admin/audiences"),
  });

  const toggleMutation = useMutation<{ id: number }, Error, { id: number; status: "active" | "paused" }>({
    mutationFn: ({ id, status }) => api.patch<{ id: number }>(`/admin/automations/${id}`, { status }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["admin", "marketing", "automations"] }),
    onError: () => notifyCritical("admin/marketing-automation-toggle", "Failed to toggle automation status"),
  });

  useEffect(() => {
    if (listQuery.isError) {
      notifyCritical("admin/marketing-automations-fetch", "Failed to load marketing automations");
    }
  }, [listQuery.isError]);

  const closeEditor = () => {
    setEditorOpen(false);
    setEditingAutomation(null);
  };

  if (listQuery.isLoading) {
    return (
      <div role="status" aria-label={t("common.loading")} className="space-y-2 py-4">
        {Array.from({ length: 3 }, (_, i) => (
          <Skeleton key={i} radius="md" className="h-12 w-full" />
        ))}
      </div>
    );
  }
  if (listQuery.isError) return <QueryError onRetry={() => void listQuery.refetch()} />;

  const automations = listQuery.data?.automations ?? [];
  const filteredAutomations = filterMarketingRows(automations, filters, {
    getSearchText: (a) => [a.name],
    getKind: (a) => a.kind,
    getStatus: (a) => a.status,
  });

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[340px_1fr]">
      <div className="space-y-3">
        <p className="text-xs text-ink-soft">{t("admin.marketing.automations.subtitle")}</p>
        <Button
          variant="primary"
          size="sm"
          data-testid="new-automation-btn"
          onClick={() => {
            setEditingAutomation(null);
            setEditorOpen(true);
          }}
        >
          {t("admin.marketing.automations.newAutomation")}
        </Button>
        {automations.length === 0 ? (
          <p className="py-6 text-sm text-ink-soft">{t("admin.marketing.automations.listEmpty")}</p>
        ) : (
          <>
            <MarketingFilterBar
              filters={filters}
              onChange={setFilters}
              searchLabel={t("admin.marketing.filters.searchLabel")}
              searchPlaceholder={t("admin.marketing.filters.searchPlaceholder")}
              kindOptions={[
                { value: "triggered", label: t("admin.marketing.automations.kind.triggered") },
                { value: "adhoc", label: t("admin.marketing.automations.kind.adhoc") },
              ]}
              kindLabel={t("admin.marketing.filters.kindLabel")}
              kindAllLabel={t("admin.marketing.filters.kindAll")}
              statusOptions={[
                { value: "active", label: t("admin.marketing.status.active") },
                { value: "paused", label: t("admin.marketing.status.paused") },
                { value: "archived", label: t("admin.marketing.status.archived") },
              ]}
              statusLabel={t("admin.marketing.filters.statusLabel")}
              statusAllLabel={t("admin.marketing.filters.statusAll")}
              includeArchivedLabel={t("admin.marketing.filters.includeArchived")}
            />
            {filteredAutomations.length === 0 ? (
              <p className="py-6 text-sm text-ink-soft">{t("admin.marketing.filters.noMatches")}</p>
            ) : (
              <div
                className="divide-y divide-cream-deep overflow-hidden rounded-novel bg-white shadow-novel"
                data-testid="automations-list"
              >
                {filteredAutomations.map((auto) => {
                  const isSelected = editorOpen && editingAutomation?.id === auto.id;
                  return (
                    <div
                      key={auto.id}
                      aria-current={isSelected}
                      className={`flex items-center gap-2 px-3 py-2.5 transition-colors ${
                        isSelected ? "bg-periwinkle/15 ring-1 ring-inset ring-periwinkle" : ""
                      }`}
                    >
                      <button
                        type="button"
                        data-testid={`edit-automation-${auto.id}`}
                        className="min-w-0 flex-1 text-left text-sm hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-periwinkle"
                        onClick={() => {
                          setEditingAutomation(auto);
                          setEditorOpen(true);
                        }}
                      >
                        <span className="block truncate font-semibold text-ink">{auto.name}</span>
                        <span className="block truncate text-xs text-ink-soft">
                          {t(`admin.marketing.automations.kind.${auto.kind}`)}
                        </span>
                      </button>
                      <AutomationStatusChip status={auto.status} />
                      {auto.status !== "archived" && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="shrink-0"
                          loading={toggleMutation.isPending && toggleMutation.variables?.id === auto.id}
                          data-testid={`toggle-automation-${auto.id}`}
                          onClick={() =>
                            toggleMutation.mutate({
                              id: auto.id,
                              status: auto.status === "active" ? "paused" : "active",
                            })
                          }
                        >
                          {auto.status === "active"
                            ? t("admin.marketing.automations.pause")
                            : t("admin.marketing.automations.activate")}
                        </Button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>

      <div>
        {editorOpen ? (
          // `key` forces a remount when the selected automation changes (or on the
          // create/edit switch) — without it, clicking a different row while an
          // editor is already open reuses the mounted instance: its form state
          // stays stuck on the PREVIOUS automation, and any pending post-save
          // auto-close timer (see closeTimerRef below) survives across the
          // switch and can close a completely different editor session (this is
          // exactly what the browser proof caught: save, immediately reopen a
          // different/same row to hit Run Now, and the earlier save's timer
          // yanked the editor closed mid-confirm).
          <AutomationEditor
            key={editingAutomation?.id ?? "new"}
            automation={editingAutomation}
            templates={templatesQuery.data?.templates ?? []}
            audiences={audiencesQuery.data?.audiences ?? []}
            onDone={closeEditor}
            onCancel={closeEditor}
            onNavigateToOverview={onNavigateToOverview}
          />
        ) : (
          <div className="py-16 flex flex-col items-center gap-3">
            <span className="font-marker text-2xl text-ink-soft/40">novel?</span>
            <p className="font-hand text-ink-soft text-lg">{t("admin.marketing.automations.selectPrompt")}</p>
          </div>
        )}
      </div>
    </div>
  );
}
