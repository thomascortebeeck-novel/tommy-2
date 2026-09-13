import React, { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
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
 * Audiences panel (Task 10, Part B). Left = audience list (name, description,
 * filter summary, last-known estimated_size); right = create/edit form for the
 * allowlisted filter fields (language, city, created before/after, hasBooked
 * tri-state) backed by AudienceFilterExpr (packages/shared/src/schemas.ts).
 *
 * estimated_size on the list row is whatever GET /admin/audiences last
 * persisted (possibly stale or never computed for a brand-new audience). The
 * editor re-fetches GET /admin/audiences/:id when opened, which recomputes and
 * returns a FRESH `estimatedSize` — that's the number shown in the editor, and
 * the one AutomationsPanel's "Run now" confirm dialog reuses as its estimate.
 */

interface AudienceListRow {
  id: number;
  name: string;
  description: string | null;
  filter_expr: Record<string, unknown>;
  estimated_size: number | null;
  created_at: string;
  updated_at: string;
}

interface AudienceDetail extends AudienceListRow {
  estimatedSize: number;
}

const INPUT =
  "w-full rounded-novel border border-cream-deep px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-periwinkle";

const EMPTY_FORM = {
  name: "",
  description: "",
  language: "" as "" | "nl" | "en",
  city: "",
  createdAfter: "",
  createdBefore: "",
  hasBooked: "any" as "any" | "yes" | "no",
};

type FormState = typeof EMPTY_FORM;

function rowToForm(row: AudienceListRow): FormState {
  const fe = row.filter_expr ?? {};
  const language = typeof fe["language"] === "string" ? (fe["language"] as "nl" | "en") : "";
  const city = typeof fe["city"] === "string" ? (fe["city"] as string) : "";
  const createdAfter =
    typeof fe["createdAfter"] === "string" ? (fe["createdAfter"] as string).slice(0, 10) : "";
  const createdBefore =
    typeof fe["createdBefore"] === "string" ? (fe["createdBefore"] as string).slice(0, 10) : "";
  const hasBooked = typeof fe["hasBooked"] === "boolean" ? (fe["hasBooked"] ? "yes" : "no") : "any";
  return {
    name: row.name,
    description: row.description ?? "",
    language,
    city,
    createdAfter,
    createdBefore,
    hasBooked,
  };
}

/** Form state → { name, description?, filterExpr } matching AudienceCreate /
 *  AudienceUpdate. Date inputs are plain YYYY-MM-DD; the server's z.string()
 *  .datetime() needs a full ISO instant, so createdAfter pins UTC start-of-day
 *  and createdBefore pins UTC end-of-day (inclusive of the whole selected day). */
function formToPayload(f: FormState) {
  const filterExpr: Record<string, unknown> = {};
  if (f.language) filterExpr["language"] = f.language;
  if (f.city.trim()) filterExpr["city"] = f.city.trim();
  if (f.createdAfter) filterExpr["createdAfter"] = `${f.createdAfter}T00:00:00.000Z`;
  if (f.createdBefore) filterExpr["createdBefore"] = `${f.createdBefore}T23:59:59.999Z`;
  if (f.hasBooked !== "any") filterExpr["hasBooked"] = f.hasBooked === "yes";
  return {
    name: f.name.trim(),
    description: f.description.trim() === "" ? undefined : f.description.trim(),
    filterExpr,
  };
}

/** Human-readable filter summary chips for the list row (no raw JSON dump). */
function FilterSummary({ filterExpr }: { filterExpr: Record<string, unknown> }) {
  const { t } = useTranslation();
  const chips: string[] = [];
  if (typeof filterExpr["language"] === "string") {
    chips.push(t(`admin.marketing.audiences.field.language${filterExpr["language"] === "nl" ? "Nl" : "En"}`));
  }
  if (typeof filterExpr["city"] === "string") chips.push(String(filterExpr["city"]));
  if (typeof filterExpr["createdAfter"] === "string") {
    chips.push(`${t("admin.marketing.audiences.field.createdAfter")}: ${String(filterExpr["createdAfter"]).slice(0, 10)}`);
  }
  if (typeof filterExpr["createdBefore"] === "string") {
    chips.push(`${t("admin.marketing.audiences.field.createdBefore")}: ${String(filterExpr["createdBefore"]).slice(0, 10)}`);
  }
  if (typeof filterExpr["hasBooked"] === "boolean") {
    chips.push(
      t(`admin.marketing.audiences.field.hasBooked${filterExpr["hasBooked"] ? "Yes" : "No"}`),
    );
  }
  if (chips.length === 0) return <span className="text-xs text-ink-soft">{t("admin.marketing.audiences.noFilters")}</span>;
  return (
    <span className="flex flex-wrap gap-1">
      {chips.map((c, i) => (
        <span key={i} className="rounded-novel-pill bg-cream-deep px-2 py-0.5 text-xs text-ink-soft">
          {c}
        </span>
      ))}
    </span>
  );
}

function EstimatedSizeBadge({ size }: { size: number | null }) {
  const { t } = useTranslation();
  return (
    <span className="shrink-0 rounded-novel-pill bg-periwinkle/20 px-2 py-0.5 text-xs font-semibold text-ink">
      {size === null ? t("admin.marketing.audiences.estimateUnknown") : `~${size}`}
    </span>
  );
}

function AudienceEditor({
  audience,
  onDone,
  onCancel,
}: {
  audience: AudienceListRow | null; // null = create
  onDone: () => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const isEdit = audience !== null;
  const [form, setForm] = useState<FormState>(audience ? rowToForm(audience) : { ...EMPTY_FORM });
  const [feedback, setFeedback] = useState<{ msg: string; ok: boolean } | null>(null);
  // Tracks the post-save auto-close timer so it can be cancelled on unmount — without
  // this, reopening a different (or the same) audience within the 600ms window lets a
  // stale timer from a PRIOR save close the editor out from under whatever is now open.
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
  }, []);

  const patch = (p: Partial<FormState>) => setForm((f) => ({ ...f, ...p }));

  const detailQuery = useQuery<AudienceDetail>({
    queryKey: ["admin", "marketing", "audiences", audience?.id],
    queryFn: () => api.get<AudienceDetail>(`/admin/audiences/${audience!.id}`),
    enabled: isEdit,
  });

  const saveMutation = useMutation<{ id: number }, Error, void>({
    mutationFn: () => {
      const payload = formToPayload(form);
      return isEdit
        ? api.patch<{ id: number }>(`/admin/audiences/${audience!.id}`, payload)
        : api.post<{ id: number }>("/admin/audiences", payload);
    },
    onSuccess: () => {
      setFeedback({ msg: t("admin.marketing.audiences.saved"), ok: true });
      void qc.invalidateQueries({ queryKey: ["admin", "marketing", "audiences"] });
      closeTimerRef.current = setTimeout(onDone, 600);
    },
    onError: () => setFeedback({ msg: t("admin.marketing.audiences.saveError"), ok: false }),
  });

  return (
    <form
      data-testid="audience-editor"
      className="space-y-4 rounded-novel bg-white p-4 shadow-novel"
      onSubmit={(e) => {
        e.preventDefault();
        setFeedback(null);
        saveMutation.mutate();
      }}
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="block text-sm sm:col-span-2">
          <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-ink-soft/70">
            {t("admin.marketing.audiences.field.name")}
          </span>
          <input
            required
            className={INPUT}
            value={form.name}
            data-testid="audience-name-input"
            onChange={(e) => patch({ name: e.target.value })}
          />
        </label>
        <label className="block text-sm sm:col-span-2">
          <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-ink-soft/70">
            {t("admin.marketing.audiences.field.description")}
          </span>
          <textarea
            rows={2}
            className={INPUT}
            value={form.description}
            onChange={(e) => patch({ description: e.target.value })}
          />
        </label>
      </div>

      <div className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-ink-soft/70">
          {t("admin.marketing.audiences.filtersTitle")}
        </p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="block text-sm">
            <span className="mb-1 block text-xs text-ink-soft/70">
              {t("admin.marketing.audiences.field.language")}
            </span>
            <select
              className={INPUT}
              value={form.language}
              onChange={(e) => patch({ language: e.target.value as FormState["language"] })}
            >
              <option value="">{t("admin.marketing.audiences.field.languageAny")}</option>
              <option value="nl">{t("admin.marketing.audiences.field.languageNl")}</option>
              <option value="en">{t("admin.marketing.audiences.field.languageEn")}</option>
            </select>
          </label>
          <label className="block text-sm">
            <span className="mb-1 block text-xs text-ink-soft/70">
              {t("admin.marketing.audiences.field.city")}
            </span>
            <input className={INPUT} value={form.city} onChange={(e) => patch({ city: e.target.value })} />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block text-xs text-ink-soft/70">
              {t("admin.marketing.audiences.field.createdAfter")}
            </span>
            <input
              type="date"
              className={INPUT}
              value={form.createdAfter}
              onChange={(e) => patch({ createdAfter: e.target.value })}
            />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block text-xs text-ink-soft/70">
              {t("admin.marketing.audiences.field.createdBefore")}
            </span>
            <input
              type="date"
              className={INPUT}
              value={form.createdBefore}
              onChange={(e) => patch({ createdBefore: e.target.value })}
            />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block text-xs text-ink-soft/70">
              {t("admin.marketing.audiences.field.hasBooked")}
            </span>
            <select
              className={INPUT}
              value={form.hasBooked}
              onChange={(e) => patch({ hasBooked: e.target.value as FormState["hasBooked"] })}
            >
              <option value="any">{t("admin.marketing.audiences.field.hasBookedAny")}</option>
              <option value="yes">{t("admin.marketing.audiences.field.hasBookedYes")}</option>
              <option value="no">{t("admin.marketing.audiences.field.hasBookedNo")}</option>
            </select>
          </label>
        </div>
      </div>

      <div className="rounded-novel bg-cream/60 px-3 py-2 text-sm" data-testid="audience-estimate">
        <span className="font-semibold text-ink-soft">{t("admin.marketing.audiences.estimatedSizeLabel")}: </span>
        {!isEdit ? (
          <span className="text-ink-soft">{t("admin.marketing.audiences.estimateSaveFirst")}</span>
        ) : detailQuery.isLoading ? (
          <span className="text-ink-soft">{t("admin.marketing.audiences.estimateLoading")}</span>
        ) : detailQuery.isError ? (
          <span className="text-ink-soft">{t("admin.marketing.audiences.estimateUnknown")}</span>
        ) : (
          <span className="font-semibold text-ink">~{detailQuery.data?.estimatedSize}</span>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" variant="primary" size="sm" loading={saveMutation.isPending} data-testid="save-audience-btn">
          {t("admin.marketing.audiences.save")}
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          {t("admin.marketing.audiences.cancel")}
        </Button>
        {feedback && (
          <p className={`text-xs ${feedback.ok ? "text-green-600" : "text-red-500"}`}>{feedback.msg}</p>
        )}
      </div>
    </form>
  );
}

export function AudiencesPanel() {
  const { t } = useTranslation();
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingAudience, setEditingAudience] = useState<AudienceListRow | null>(null);
  const [filters, setFilters] = useState<MarketingFilterState>(DEFAULT_MARKETING_FILTER_STATE);

  const listQuery = useQuery<{ audiences: AudienceListRow[] }>({
    queryKey: ["admin", "marketing", "audiences"],
    queryFn: () => api.get<{ audiences: AudienceListRow[] }>("/admin/audiences"),
  });

  useEffect(() => {
    if (listQuery.isError) {
      notifyCritical("admin/marketing-audiences-fetch", "Failed to load marketing audiences");
    }
  }, [listQuery.isError]);

  const closeEditor = () => {
    setEditorOpen(false);
    setEditingAudience(null);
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

  const audiences = listQuery.data?.audiences ?? [];
  const filteredAudiences = filterMarketingRows(audiences, filters, {
    getSearchText: (aud) => [aud.name],
  });

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[340px_1fr]">
      <div className="space-y-3">
        <p className="text-xs text-ink-soft">{t("admin.marketing.audiences.subtitle")}</p>
        <Button
          variant="primary"
          size="sm"
          data-testid="new-audience-btn"
          onClick={() => {
            setEditingAudience(null);
            setEditorOpen(true);
          }}
        >
          {t("admin.marketing.audiences.newAudience")}
        </Button>
        {audiences.length === 0 ? (
          <p className="py-6 text-sm text-ink-soft">{t("admin.marketing.audiences.listEmpty")}</p>
        ) : (
          <>
            <MarketingFilterBar
              filters={filters}
              onChange={setFilters}
              searchLabel={t("admin.marketing.filters.searchLabel")}
              searchPlaceholder={t("admin.marketing.filters.searchPlaceholder")}
            />
            {filteredAudiences.length === 0 ? (
              <p className="py-6 text-sm text-ink-soft">{t("admin.marketing.filters.noMatches")}</p>
            ) : (
              <div className="divide-y divide-cream-deep overflow-hidden rounded-novel bg-white shadow-novel" data-testid="audiences-list">
                {filteredAudiences.map((aud) => {
                  const isSelected = editorOpen && editingAudience?.id === aud.id;
                  return (
                    <button
                      key={aud.id}
                      type="button"
                      aria-current={isSelected}
                      data-testid={`edit-audience-${aud.id}`}
                      className={`flex w-full flex-col gap-1 px-3 py-2.5 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-periwinkle ${
                        isSelected ? "bg-periwinkle/15 ring-1 ring-inset ring-periwinkle" : "hover:bg-cream"
                      }`}
                      onClick={() => {
                        setEditingAudience(aud);
                        setEditorOpen(true);
                      }}
                    >
                      <span className="flex items-center justify-between gap-2">
                        <span className="min-w-0 truncate font-semibold text-ink">{aud.name}</span>
                        <EstimatedSizeBadge size={aud.estimated_size} />
                      </span>
                      {aud.description && <span className="truncate text-xs text-ink-soft">{aud.description}</span>}
                      <FilterSummary filterExpr={aud.filter_expr ?? {}} />
                    </button>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>

      <div>
        {editorOpen ? (
          // `key` forces a remount when the selected audience changes (or on the
          // create/edit switch) — without it, clicking a different row while an
          // editor is already open reuses the mounted instance: its form state
          // stays stuck on the PREVIOUS audience, and any pending post-save
          // auto-close timer (see closeTimerRef below) survives across the
          // switch and can close a completely different editor session.
          <AudienceEditor
            key={editingAudience?.id ?? "new"}
            audience={editingAudience}
            onDone={closeEditor}
            onCancel={closeEditor}
          />
        ) : (
          <div className="py-16 flex flex-col items-center gap-3">
            <span className="font-marker text-2xl text-ink-soft/40">novel?</span>
            <p className="font-hand text-ink-soft text-lg">{t("admin.marketing.audiences.selectPrompt")}</p>
          </div>
        )}
      </div>
    </div>
  );
}
