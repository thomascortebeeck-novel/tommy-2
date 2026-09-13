import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { Button } from "../ui/Button";
import { Tag } from "../ui/Tag";
import { QueryError } from "../ui/QueryError";
import { Skeleton } from "../ui/Skeleton";
import { GameEditor, type FlowListItem } from "./GamesTab";
import { ThemesPanel } from "./ThemesPanel";

/**
 * Communication flows tab (comm-flow redesign 2026-07-11). Two sub-tabs:
 *  - Custom: four templates, one per booking shape (activity / restaurant /
 *    activity+restaurant / restaurant+activity). The worker picks the template
 *    matching the booking's shape (strict).
 *  - Theme: full CRUD on themed experiences + their WhatsApp stories.
 */

type CustomShape = "activity" | "restaurant" | "activity_restaurant" | "restaurant_activity";
const CUSTOM_SHAPES: readonly CustomShape[] = [
  "activity",
  "restaurant",
  "activity_restaurant",
  "restaurant_activity",
];

type Audience = "couple" | "friends" | "colleagues";
const AUDIENCES: readonly Audience[] = ["couple", "friends", "colleagues"];

/** Latest active dayof_custom flow per shape FOR ONE AUDIENCE (append-only
 *  versions collapse). The dispatcher prefers the booking's exact audience and
 *  falls back to the couple set — so an empty friends/colleagues tile simply
 *  means "couple flow is used" until authored. */
function activeByShape(flows: FlowListItem[], audience: Audience): Map<CustomShape, FlowListItem> {
  const byShape = new Map<CustomShape, FlowListItem>();
  for (const f of flows) {
    if (f.kind === "dayof_custom" && f.active && f.custom_shape && (f.audience_type ?? "couple") === audience) {
      byShape.set(f.custom_shape as CustomShape, f);
    }
  }
  return byShape;
}

function CustomPanel() {
  const { t } = useTranslation();
  const [audience, setAudience] = useState<Audience>("couple");
  const [editor, setEditor] = useState<{ open: boolean; flowId: string | null; shape: CustomShape }>(
    { open: false, flowId: null, shape: "activity" },
  );

  const listQuery = useQuery<{ flows: FlowListItem[] }>({
    queryKey: ["admin", "flows"],
    queryFn: () => api.get("/admin/flows"),
  });

  if (listQuery.isLoading) {
    return (
      <div role="status" aria-label={t("common.loading")} className="space-y-2 py-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} radius="md" className="h-12 w-full" />
        ))}
      </div>
    );
  }
  if (listQuery.isError) return <QueryError onRetry={() => void listQuery.refetch()} />;

  const flows = listQuery.data?.flows ?? [];
  const byShape = activeByShape(flows, audience);
  const activeGames = flows.filter((f) => (!f.kind || f.kind === "game") && f.active);
  const closeEditor = () => setEditor({ open: false, flowId: null, shape: "activity" });

  return (
    <div className="space-y-4" data-testid="custom-panel">
      <p className="text-sm text-ink-soft">{t("admin.flows.customHint")}</p>

      {/* Audience axis (operator 2026-07-22): each audience owns its own 4
          shape templates; couple is the dispatch fallback for the others. */}
      <div className="flex gap-1" role="tablist" aria-label={t("admin.flows.audienceLabel")}>
        {AUDIENCES.map((a) => (
          <button
            key={a}
            role="tab"
            aria-selected={audience === a}
            data-testid={`flows-audience-${a}`}
            className={`px-3 py-1.5 text-xs font-semibold rounded-novel-pill transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-periwinkle ${
              audience === a ? "bg-ink text-white" : "bg-cream-deep text-ink-soft hover:text-ink"
            }`}
            onClick={() => {
              setAudience(a);
              closeEditor();
            }}
          >
            {t(`admin.flows.audience.${a}`)}
          </button>
        ))}
      </div>
      {audience !== "couple" && (
        <p className="text-xs text-ink-soft" data-testid="audience-fallback-note">
          {t("admin.flows.audienceFallbackNote")}
        </p>
      )}

      {editor.open && (
        <GameEditor
          flowId={editor.flowId}
          createKind="dayof_custom"
          customShape={editor.shape}
          audienceType={audience}
          games={activeGames}
          onDone={closeEditor}
          onCancel={closeEditor}
        />
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {CUSTOM_SHAPES.map((shape) => {
          const flow = byShape.get(shape);
          return (
            <div key={shape} className="flex items-center justify-between gap-3 rounded-novel border border-cream-deep bg-white p-4" data-testid={`custom-shape-${shape}`}>
              <div className="flex flex-col gap-0.5">
                <span className="font-semibold text-ink">{t(`admin.flows.shape.${shape}`)}</span>
                {flow ? (
                  <Tag>{t("admin.games.activeTag")}</Tag>
                ) : (
                  <span className="text-[11px] text-ink-soft">{t("admin.flows.shapeEmpty")}</span>
                )}
              </div>
              {flow ? (
                <button
                  className="text-xs text-periwinkle underline hover:no-underline"
                  data-testid={`edit-shape-${shape}`}
                  onClick={() => setEditor({ open: true, flowId: flow.id, shape })}
                >
                  {t("admin.games.edit")}
                </button>
              ) : (
                <Button
                  variant="outline"
                  size="sm"
                  data-testid={`create-shape-${shape}`}
                  onClick={() => setEditor({ open: true, flowId: null, shape })}
                >
                  {t("admin.flows.createTemplate")}
                </Button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function FlowsTab() {
  const { t } = useTranslation();
  const [sub, setSub] = useState<"custom" | "theme">("custom");

  return (
    <div className="space-y-4">
      <p className="text-sm text-ink-soft">{t("admin.flows.subtitle")}</p>
      <nav role="tablist" aria-label={t("admin.flows.subTabs")} className="flex gap-1 border-b border-cream-deep">
        {(["custom", "theme"] as const).map((s) => (
          <button
            key={s}
            role="tab"
            aria-selected={sub === s}
            id={`flows-subtab-${s}`}
            data-testid={`flows-subtab-${s}`}
            className={`px-4 py-2 text-sm font-semibold rounded-t-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-periwinkle ${
              sub === s ? "bg-white border border-b-white border-cream-deep text-ink -mb-px" : "text-ink-soft hover:text-ink"
            }`}
            onClick={() => setSub(s)}
          >
            {t(`admin.flows.sub.${s}`)}
          </button>
        ))}
      </nav>
      <div role="tabpanel" aria-labelledby={`flows-subtab-${sub}`}>
        {sub === "custom" ? <CustomPanel /> : <ThemesPanel />}
      </div>
    </div>
  );
}
