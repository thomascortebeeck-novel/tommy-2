import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { Button } from "../ui/Button";
import { Tag } from "../ui/Tag";
import { QueryError } from "../ui/QueryError";
import { Skeleton } from "../ui/Skeleton";
import { GameEditor, type FlowListItem } from "./GamesTab";
import { TaxonEditForm, type TaxonDraft } from "./TaxonEditForm";

/**
 * Theme sub-tab (comm-flow redesign 2026-07-11): full CRUD on themed
 * experiences. Each theme has a title + description that render on its public
 * page (/browse/theme/:slug), and its own WhatsApp story (a dayof_theme flow).
 * "Delete" archives (active=false) — the no-DELETE rail plus the bookings
 * theme_id FK forbid removal.
 */

interface Theme {
  themeId: number;
  name: string;
  nameEn?: string | null;
  slug: string;
  description: string | null;
  descriptionEn?: string | null;
  activityId: number | null;
  restaurantId: number | null;
  themeTags: string[];
  active: boolean;
  imageAssetId?: string | null;
  imageUrl?: string | null;
  seoTitleNl?: string | null;
  seoTitleEn?: string | null;
  seoDescriptionNl?: string | null;
  seoDescriptionEn?: string | null;
  ogImageUrl?: string | null;
  noindex?: boolean;
}

/** Audience axis (operator 2026-07-22) — mirrors FlowsTab's CustomPanel: each
 *  audience owns its own story per theme; couple is the dispatch fallback. */
type Audience = "couple" | "friends" | "colleagues";
const AUDIENCES: readonly Audience[] = ["couple", "friends", "colleagues"];

/** Auto-slug from a name: lowercase, spaces→dashes, strip punctuation. */
function slugify(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

const INPUT = "w-full rounded-novel border border-cream-deep px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-periwinkle";

function themeDraftToBody(d: TaxonDraft, isEdit: boolean, activityId: string, restaurantId: string) {
  return {
    name: d.nameNl.trim(),
    nameEn: d.nameEn.trim() || null,
    description: d.descriptionNl.trim() || (isEdit ? null : undefined),
    descriptionEn: d.descriptionEn.trim() || (isEdit ? null : undefined),
    themeTags: d.tags,
    ...(activityId.trim() ? { activityId: Number(activityId) } : isEdit ? { activityId: null } : {}),
    ...(restaurantId.trim() ? { restaurantId: Number(restaurantId) } : isEdit ? { restaurantId: null } : {}),
    imageAssetId: d.imageAssetId,
    imageUrl: d.imageUrl,
    seoTitleNl: d.seoTitleNl || null,
    seoTitleEn: d.seoTitleEn || null,
    seoDescriptionNl: d.seoDescriptionNl || null,
    seoDescriptionEn: d.seoDescriptionEn || null,
    noindex: d.noindex,
  };
}

function ThemeForm({
  theme,
  onDone,
  onCancel,
}: {
  theme: Theme | null; // null = create
  onDone: () => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const isEdit = theme !== null;
  const [feedback, setFeedback] = useState<{ msg: string; ok: boolean } | null>(null);
  const [activityId, setActivityId] = useState(theme?.activityId != null ? String(theme.activityId) : "");
  const [restaurantId, setRestaurantId] = useState(theme?.restaurantId != null ? String(theme.restaurantId) : "");

  // TaxonEditForm.onSubmit hands us the draft directly; passing it as the
  // mutation variable (rather than stashing it in state and reading a
  // `draft` closure) avoids a stale-read on the very first save, since
  // mutate() invokes mutationFn before any state update has re-rendered.
  const mutation = useMutation<unknown, Error, TaxonDraft>({
    mutationFn: (d) => {
      const body = themeDraftToBody(d, isEdit, activityId, restaurantId);
      return isEdit
        ? api.patch(`/admin/themes/${theme!.themeId}`, body)
        : api.post("/admin/themes", { ...body, slug: slugify(body.name) });
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["admin", "themes"] });
      void qc.invalidateQueries({ queryKey: ["browse", "taxonomy"] });
      setTimeout(onDone, 400);
      setFeedback({ msg: t("admin.themes.saved"), ok: true });
    },
    onError: (err) =>
      setFeedback({
        msg: err.message.includes("slug_taken") ? t("admin.themes.slugTaken") : t("admin.games.saveError"),
        ok: false,
      }),
  });

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="block text-sm">
          <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-ink-soft/70">
            {t("admin.themes.activityId")}
          </span>
          <input
            type="number"
            min={1}
            className={INPUT}
            data-testid="theme-activity-id"
            value={activityId}
            onChange={(e) => setActivityId(e.target.value)}
          />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-ink-soft/70">
            {t("admin.themes.restaurantId")}
          </span>
          <input
            type="number"
            min={1}
            className={INPUT}
            data-testid="theme-restaurant-id"
            value={restaurantId}
            onChange={(e) => setRestaurantId(e.target.value)}
          />
        </label>
      </div>
      <TaxonEditForm
        mode={isEdit ? "edit" : "create"}
        lockKeyAndSlug
        urlPrefix="/browse/theme"
        initial={isEdit ? {
          key: theme!.slug, slug: theme!.slug,
          nameNl: theme!.name, nameEn: theme!.nameEn ?? "",
          descriptionNl: theme!.description ?? "", descriptionEn: theme!.descriptionEn ?? "",
          tags: theme!.themeTags,
          imageAssetId: theme!.imageAssetId ?? null, imageUrl: theme!.imageUrl ?? null,
          seoTitleNl: theme!.seoTitleNl ?? "", seoTitleEn: theme!.seoTitleEn ?? "",
          seoDescriptionNl: theme!.seoDescriptionNl ?? "", seoDescriptionEn: theme!.seoDescriptionEn ?? "",
          ogImageUrl: theme!.ogImageUrl ?? null, noindex: theme!.noindex ?? false,
        } : null}
        saving={mutation.isPending}
        error={feedback && !feedback.ok ? feedback.msg : null}
        onSubmit={(d) => mutation.mutate(d)}
        onCancel={onCancel}
      />
    </div>
  );
}

export function ThemesPanel() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [form, setForm] = useState<{ open: boolean; theme: Theme | null }>({ open: false, theme: null });
  const [audience, setAudience] = useState<Audience>("couple");
  const [storyEditor, setStoryEditor] = useState<{ open: boolean; flowId: string | null; themeId: number }>(
    { open: false, flowId: null, themeId: 0 },
  );

  const themesQuery = useQuery<{ themes: Theme[] }>({
    queryKey: ["admin", "themes"],
    queryFn: () => api.get("/admin/themes"),
  });
  const flowsQuery = useQuery<{ flows: FlowListItem[] }>({
    queryKey: ["admin", "flows"],
    queryFn: () => api.get("/admin/flows"),
  });

  const archiveMutation = useMutation<unknown, Error, number>({
    mutationFn: (themeId) => api.delete(`/admin/themes/${themeId}`),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["admin", "themes"] });
      void qc.invalidateQueries({ queryKey: ["browse", "taxonomy"] });
    },
  });
  const unarchiveMutation = useMutation<unknown, Error, number>({
    mutationFn: (themeId) => api.patch(`/admin/themes/${themeId}`, { active: true }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["admin", "themes"] }),
  });

  if (themesQuery.isLoading) {
    return (
      <div role="status" aria-label={t("common.loading")} className="space-y-2 py-4">
        {Array.from({ length: 3 }).map((_, i) => (
          <Skeleton key={i} radius="md" className="h-12 w-full" />
        ))}
      </div>
    );
  }
  if (themesQuery.isError) return <QueryError onRetry={() => void themesQuery.refetch()} />;

  const themes = themesQuery.data?.themes ?? [];
  const activeGames = (flowsQuery.data?.flows ?? []).filter((f) => (!f.kind || f.kind === "game") && f.active);
  /** Active dayof_theme flow per theme_id FOR THE SELECTED AUDIENCE (the
   *  theme's WhatsApp story). An empty non-couple slot means the dispatcher
   *  falls back to the couple story until one is authored. */
  const storyByTheme = new Map<number, FlowListItem>();
  for (const f of flowsQuery.data?.flows ?? []) {
    if (
      f.kind === "dayof_theme" &&
      f.active &&
      f.theme_id != null &&
      (f.audience_type ?? "couple") === audience
    ) {
      storyByTheme.set(f.theme_id, f);
    }
  }
  const closeStoryEditor = () => setStoryEditor({ open: false, flowId: null, themeId: 0 });

  return (
    <div className="space-y-4" data-testid="themes-panel">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-ink-soft">{t("admin.themes.subtitle")}</p>
        <Button
          variant="primary"
          size="sm"
          data-testid="new-theme-btn"
          onClick={() => setForm({ open: true, theme: null })}
        >
          {t("admin.themes.newTheme")}
        </Button>
      </div>

      <div className="flex gap-1" role="tablist" aria-label={t("admin.flows.audienceLabel")}>
        {AUDIENCES.map((a) => (
          <button
            key={a}
            role="tab"
            aria-selected={audience === a}
            data-testid={`themes-audience-${a}`}
            className={`px-3 py-1.5 text-xs font-semibold rounded-novel-pill transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-periwinkle ${
              audience === a ? "bg-ink text-white" : "bg-cream-deep text-ink-soft hover:text-ink"
            }`}
            onClick={() => {
              setAudience(a);
              closeStoryEditor();
            }}
          >
            {t(`admin.flows.audience.${a}`)}
          </button>
        ))}
      </div>
      {audience !== "couple" && (
        <p className="text-xs text-ink-soft" data-testid="themes-audience-fallback-note">
          {t("admin.flows.audienceFallbackNote")}
        </p>
      )}

      {form.open && <ThemeForm theme={form.theme} onDone={() => setForm({ open: false, theme: null })} onCancel={() => setForm({ open: false, theme: null })} />}

      {storyEditor.open && (
        <GameEditor
          flowId={storyEditor.flowId}
          createKind="dayof_theme"
          themeId={storyEditor.themeId}
          audienceType={audience}
          games={activeGames}
          onDone={closeStoryEditor}
          onCancel={closeStoryEditor}
        />
      )}

      {themes.length === 0 ? (
        <p className="py-10 text-center font-hand text-lg text-ink-soft">{t("admin.themes.empty")}</p>
      ) : (
        <div className="divide-y divide-cream-deep overflow-hidden rounded-novel bg-white shadow-novel">
          {themes.map((th) => {
            const story = storyByTheme.get(th.themeId);
            return (
              <div key={th.themeId} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm" data-testid={`theme-row-${th.themeId}`}>
                <div className="flex min-w-0 flex-col gap-0.5">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-ink">{th.name}</span>
                    {!th.active && <Tag>{t("admin.themes.archived")}</Tag>}
                    {th.themeTags.map((tag) => (
                      <span key={tag} className="rounded bg-cream-deep px-1.5 py-0.5 text-[10px] text-ink-soft">{tag}</span>
                    ))}
                  </div>
                  <a href={`/browse/theme/${th.slug}`} className="text-[11px] text-periwinkle underline" target="_blank" rel="noreferrer">
                    /browse/theme/{th.slug}
                  </a>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <button className="text-xs text-periwinkle underline hover:no-underline" data-testid={`edit-theme-${th.themeId}`} onClick={() => setForm({ open: true, theme: th })}>
                    {t("admin.games.edit")}
                  </button>
                  <button
                    className="text-xs text-periwinkle underline hover:no-underline"
                    data-testid={`theme-story-${th.themeId}`}
                    onClick={() => setStoryEditor({ open: true, flowId: story?.id ?? null, themeId: th.themeId })}
                  >
                    {story ? t("admin.themes.editStory") : t("admin.themes.newStory")}
                  </button>
                  {th.active ? (
                    <button className="text-xs text-red-500 underline hover:no-underline" data-testid={`archive-theme-${th.themeId}`} onClick={() => archiveMutation.mutate(th.themeId)}>
                      {t("admin.themes.delete")}
                    </button>
                  ) : (
                    <button className="text-xs text-green-600 underline hover:no-underline" onClick={() => unarchiveMutation.mutate(th.themeId)}>
                      {t("admin.themes.restore")}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
