import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  DAYOF_MAX_BLOCKS_PER_SEGMENT,
  FLOW_TOKENS,
  type DayofSegment,
} from "@novel/shared";
import type { EditorNode } from "./GamesTab";

/**
 * Day-of flow preview (comm-flow plan 2026-07-11, Phase 2): renders the
 * editor's blocks against sample booking shapes so admins SEE that one
 * custom template serves 1-leg and 2-leg evenings in either order — which
 * segments skip, what the resolved copy reads like, what the per-segment
 * cap drops. Mirrors resolveFlowSequence semantics client-side with a fixed
 * sample timeline; the worker resolver stays the source of truth at send time.
 */

type ShapeKey = "two_leg" | "two_leg_rev" | "one_activity" | "one_restaurant";

const SHAPES: Record<ShapeKey, Array<"activity" | "restaurant">> = {
  two_leg: ["activity", "restaurant"],
  two_leg_rev: ["restaurant", "activity"],
  one_activity: ["activity"],
  one_restaurant: ["restaurant"],
};

/** Sample venues per slot type — aligned with the manifest's example values. */
const SAMPLE_VENUE: Record<"activity" | "restaurant", { name: string; address: string }> = {
  activity: { name: "Atelier Klei en Zo", address: "Kloosterstraat 12, Antwerpen" },
  restaurant: { name: "Camino", address: "Nationalestraat 4, Antwerpen" },
};

/** Sample timeline (minutes since midnight): leg 1 19:00, 90-min legs,
 *  15-min transit, 20-min wrap-up buffer — the resolver's defaults for a
 *  booking without confirmed times. `reveal` comes from the flow's editable
 *  start time. */
const T = { leg1: 19 * 60, legMin: 90, transit: 15, buffer: 20 };

/** "HH:MM" → minutes since midnight (falls back to 09:00). */
function clockToMin(hhmm: string | undefined): number {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(hhmm ?? "");
  return m ? Number(m[1]) * 60 + Number(m[2]) : 9 * 60;
}

function fmt(min: number): string {
  return `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
}

/** Segment → [anchor minutes, leg index] for a shape; undefined = skipped. */
function segmentAnchor(
  segment: DayofSegment,
  legs: Array<"activity" | "restaurant">,
  revealMin: number,
): [number, number] | undefined {
  const legStart = [T.leg1, T.leg1 + T.legMin + T.transit];
  const legEnd = [T.leg1 + T.legMin, T.leg1 + T.legMin + T.transit + T.legMin];
  const last = legs.length - 1;
  switch (segment) {
    case "reveal":
    case "before_first":
      return [revealMin, 0];
    case "during_first_leg":
      return [legStart[0]!, 0];
    case "during_activity": {
      const k = legs.indexOf("activity");
      return k === -1 ? undefined : [legStart[k]!, k];
    }
    case "during_restaurant": {
      const k = legs.indexOf("restaurant");
      return k === -1 ? undefined : [legStart[k]!, k];
    }
    case "between":
      return legs.length > 1 ? [legEnd[0]! + T.transit, 1] : undefined;
    case "during_second_leg":
      return legs.length > 1 ? [legStart[1]!, 1] : undefined;
    case "wrap_up":
      return [legEnd[last]! + T.buffer, last];
  }
}

/** Render copy with shape-aware sample values (manifest examples as fallback). */
function renderSample(content: string, lang: "nl" | "en", legs: Array<"activity" | "restaurant">, legIndex: number): string {
  const first = SAMPLE_VENUE[legs[0]!];
  const second = legs[1] ? SAMPLE_VENUE[legs[1]] : undefined;
  const own = SAMPLE_VENUE[legs[legIndex] ?? legs[0]!];
  const overrides: Record<string, string | undefined> = {
    first_venue_name: first.name,
    first_venue_address: first.address,
    second_venue_name: second?.name,
    next_venue_name: own.name,
    next_venue_address: own.address,
    arrival_time_leg1: fmt(T.leg1),
    arrival_time_leg2: legs.length > 1 ? fmt(T.leg1 + T.legMin + T.transit) : undefined,
  };
  return content.replace(/\{\{\s*([a-z0-9_]+)\s*\}\}/g, (_m, token: string) => {
    if (token in overrides) return overrides[token] ?? "";
    const spec = FLOW_TOKENS.find((s) => s.key === token);
    return spec ? (lang === "nl" ? spec.exampleNl : spec.exampleEn) : "";
  });
}

export function FlowPreview({ nodes, revealTime }: { nodes: EditorNode[]; revealTime?: string }) {
  const { t, i18n } = useTranslation();
  const [shape, setShape] = useState<ShapeKey>("two_leg");
  const [lang, setLang] = useState<"nl" | "en">(i18n.language === "en" ? "en" : "nl");
  const legs = SHAPES[shape];
  const revealMin = clockToMin(revealTime);

  // Mirror the resolver: group by segment, cap (lowest offsets win, stable
  // by editor order), schedule at anchor + offset, sort chronologically.
  const bySegment = new Map<DayofSegment, Array<{ node: EditorNode; idx: number }>>();
  nodes.forEach((node, idx) => {
    const seg = (node.segment || "reveal") as DayofSegment;
    const group = bySegment.get(seg) ?? [];
    group.push({ node, idx });
    bySegment.set(seg, group);
  });

  const rows: Array<{ idx: number; node: EditorNode; time: number; legIndex: number; dropped: boolean }> = [];
  const skippedSegments: DayofSegment[] = [];
  for (const [seg, group] of bySegment) {
    const anchor = segmentAnchor(seg, legs, revealMin);
    if (!anchor) {
      skippedSegments.push(seg);
      continue;
    }
    const [anchorMin, legIndex] = anchor;
    const ordered = [...group].sort((a, b) => a.node.offsetMin - b.node.offsetMin || a.idx - b.idx);
    ordered.forEach((entry, k) => {
      rows.push({
        idx: entry.idx,
        node: entry.node,
        time: anchorMin + entry.node.offsetMin,
        legIndex,
        dropped: k >= DAYOF_MAX_BLOCKS_PER_SEGMENT,
      });
    });
  }
  rows.sort((a, b) => a.time - b.time || a.idx - b.idx);

  return (
    <div className="space-y-2 rounded-novel border border-cream-deep p-3" data-testid="flow-preview">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-ink-soft/70">
          {t("admin.flows.preview")}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {(Object.keys(SHAPES) as ShapeKey[]).map((s) => (
            <button
              key={s}
              type="button"
              data-testid={`preview-shape-${s}`}
              className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                shape === s ? "bg-violet text-white" : "bg-cream-deep text-ink-soft"
              }`}
              onClick={() => setShape(s)}
            >
              {t(`admin.flows.previewShape.${s}`)}
            </button>
          ))}
          <button
            type="button"
            className="rounded-full bg-cream-deep px-2 py-0.5 text-[11px] font-semibold text-ink-soft"
            onClick={() => setLang((l) => (l === "nl" ? "en" : "nl"))}
          >
            {lang.toUpperCase()}
          </button>
        </div>
      </div>

      {rows.length === 0 ? (
        <p className="py-3 text-center text-xs text-ink-soft">{t("admin.flows.previewEmpty")}</p>
      ) : (
        <div className="space-y-1.5">
          {rows.map((r) => {
            const content = lang === "nl" ? r.node.contentNl : r.node.contentEn;
            return (
              <div
                key={r.idx}
                className={`flex items-start gap-2 text-xs ${r.dropped ? "opacity-50" : ""}`}
                data-testid={`preview-row-${r.idx + 1}`}
              >
                <span className="mt-0.5 w-12 shrink-0 font-mono text-ink-soft">{fmt(r.time)}</span>
                <span className="mt-0.5 w-32 shrink-0 truncate text-[10px] uppercase tracking-wide text-ink-soft/70">
                  {t(`admin.games.segments.${r.node.segment || "reveal"}`)}
                </span>
                <span className="min-w-0 flex-1 whitespace-pre-wrap text-ink">
                  {r.node.type === "game_slot"
                    ? `🎲 ${r.node.slotMode === "pinned" ? t("admin.games.slotPinned") : t("admin.games.slotMatched")}`
                    : renderSample(content, lang, legs, r.legIndex) || "…"}
                  {r.node.type === "directions" && (
                    <span className="ml-1 text-ink-soft">[📍 Open in Google Maps]</span>
                  )}
                  {r.node.type === "buttons" && r.node.buttons.length > 0 && (
                    <span className="mt-0.5 block text-ink-soft">
                      {r.node.buttons.map((btn) => `[${lang === "nl" ? btn.titleNl : btn.titleEn}]`).join(" ")}
                    </span>
                  )}
                  {r.dropped && (
                    <span className="ml-1 text-red-500">
                      {t("admin.flows.previewDropped", { max: DAYOF_MAX_BLOCKS_PER_SEGMENT })}
                    </span>
                  )}
                </span>
              </div>
            );
          })}
        </div>
      )}

      {skippedSegments.length > 0 && (
        <p className="text-[11px] text-ink-soft">
          {skippedSegments.map((s) => t(`admin.games.segments.${s}`)).join(", ")}: {t("admin.flows.previewSkipped")}
        </p>
      )}
    </div>
  );
}
