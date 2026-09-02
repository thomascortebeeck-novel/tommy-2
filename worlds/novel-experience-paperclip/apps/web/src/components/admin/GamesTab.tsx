import React, { useState, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  FLOW_TOKENS,
  flowTokenSegmentIssues,
  unknownFlowTokens,
  type DayofSegment,
} from "@novel/shared";
import { api } from "../../lib/api";
import { Button } from "../ui/Button";
import { Tag } from "../ui/Tag";
import { QueryError } from "../ui/QueryError";
import { Skeleton } from "../ui/Skeleton";
import { AxisSliders, NEUTRAL_AXES, toAxisValues, type AxisValues } from "../ui/AxisSliders";
import { FlowPreview } from "./FlowPreview";

/**
 * Games tab — admin CRUD for WhatsApp flows (NOVA-299 wiring, operator
 * 2026-07-08). A "game" is an admin-authored flow: nodes of copy (NL+EN),
 * optional quick-reply buttons, and step-based routing. Editing nodes creates
 * a NEW flow version server-side (append-only); in-flight runs keep their
 * original nodes. Content is admin-authored — never AI free-form text; the
 * engine enforces the surprise-safety guardrail on every send.
 */

const TRIGGERS = ["booking_confirmed", "adhoc", "inbound_keyword", "time_offset"] as const;

/** Flows v2 game-matching metadata options (game_profiles). */
const GAME_TYPES = [
  "quiz",
  "fun_fact",
  "location_suggestion",
  "photo_challenge",
  "prediction",
  "this_or_that",
  "two_truths",
  "menu_roulette",
  "memory_lane",
] as const;
const TIMING_TAGS = [
  "at_confirmation",
  "before_first",
  "during_activity",
  "between",
  "during_restaurant",
  "after_last",
] as const;

/** Day-of flow segment type — the shared constant is the canonical order. */
type Segment = DayofSegment;

/**
 * Canvas redesign (2026-07-11): the evening is a vertical timeline of
 * milestone nodes (start + venue arrivals + wrap-up) with component nodes
 * placed in the BAND after each milestone. A band maps to a canonical
 * segment; the 8 stored segments collapse into 5 ordered bands for display
 * so restaurant-first / type-addressed content still lands in the right place.
 */
interface Band {
  /** Milestone shown ABOVE this band's components. */
  milestone: "start" | "stop1" | "leaving1" | "stop2" | "wrapup";
  /** Segment assigned to a NEW component dropped in this band. */
  segment: Segment;
}
const BANDS: readonly Band[] = [
  { milestone: "start", segment: "reveal" },
  { milestone: "stop1", segment: "during_first_leg" },
  { milestone: "leaving1", segment: "between" },
  { milestone: "stop2", segment: "during_second_leg" },
  { milestone: "wrapup", segment: "wrap_up" },
];
/** Which band a stored segment displays in (type aliases fold onto position). */
const SEG_BAND: Record<Segment, number> = {
  reveal: 0,
  before_first: 0,
  during_first_leg: 1,
  during_activity: 1,
  between: 2,
  during_second_leg: 3,
  during_restaurant: 3,
  wrap_up: 4,
};

/** Per-component-type accent for the node+edge canvas: a colored left bar plus
 *  a small type chip, so each node reads by type at a glance (message / game /
 *  directions). Milestones carry their own gold styling; buttons share the
 *  message accent. Colors are default-Tailwind (brand palette has no green/blue),
 *  matching the diagram legend dots. */
const TYPE_ACCENT: Record<
  EditorNode["type"],
  { bar: string; chip: string; dot: string; icon: string; labelKey: string }
> = {
  message: { bar: "border-l-violet-400", chip: "bg-violet-100 text-violet-700", dot: "bg-violet-400", icon: "💬", labelKey: "typeMessage" },
  buttons: { bar: "border-l-violet-400", chip: "bg-violet-100 text-violet-700", dot: "bg-violet-400", icon: "💬", labelKey: "typeButtons" },
  game_slot: { bar: "border-l-emerald-400", chip: "bg-emerald-100 text-emerald-700", dot: "bg-emerald-400", icon: "🎲", labelKey: "typeGameSlot" },
  directions: { bar: "border-l-sky-400", chip: "bg-sky-100 text-sky-700", dot: "bg-sky-400", icon: "🧭", labelKey: "typeDirections" },
};

interface GameProfile {
  axisActiveCalm: number;
  axisHandsonSpectator: number;
  axisNoveltyComfort: number;
  axisHeadySensory: number;
  axisLivelyIntimate: number;
  timingTags: string[];
  priority: number;
  attachedActivityId?: number;
  attachedRestaurantId?: number;
  gameType: string;
}

export interface FlowListItem {
  id: string;
  name: string;
  trigger: string;
  active: boolean;
  kind?: string;
  family_id?: string;
  theme_id?: number | null;
  custom_shape?: string | null;
  audience_type?: string | null;
  occasion_id?: number | null;
  game_type?: string | null;
  priority?: number | null;
  created_at: string;
  node_count: number;
  active_runs: number;
  completed_runs: number;
}

interface EditorButton {
  id: string;
  titleNl: string;
  titleEn: string;
  /** "" = end of flow; otherwise the target step number as string. */
  goesTo: string;
  /** Engagement signal — a 'positive' reply marks the game accepted. */
  sentiment: "" | "positive" | "negative";
}

export interface EditorNode {
  type: "message" | "buttons" | "game_slot" | "directions";
  /** directions nodes: which venue the Maps link targets (day-of only). */
  directionsTarget: "" | "first_venue" | "second_venue" | "next_venue";
  /** Any day-of node: which matched venue's photo to attach (twin of directionsTarget). */
  mediaSource: "" | "first_venue" | "second_venue" | "next_venue";
  contentNl: string;
  contentEn: string;
  buttons: EditorButton[];
  /** message nodes: default next step ("" = end). */
  nextStep: string;
  /** Phase 3 media (image/video/GIF-as-MP4) attached to this step. */
  mediaAssetId: string | null;
  mediaUrl: string | null;
  mediaMime: string | null;
  mediaSpoilerSafe: boolean;
  /** Day-of flows: which segment lane this block lives in ("" for games). */
  segment: "" | Segment;
  /** Minutes after the segment's anchor instant. */
  offsetMin: number;
  /** game_slot blocks: matched (matcher picks) or pinned (fixed game family). */
  slotMode: "" | "matched" | "pinned";
  pinnedFamily: string;
}

interface FlowDetail {
  id: string;
  name: string;
  trigger: string;
  active: boolean;
  kind?: string;
  revealTime?: string | null;
  /** Snake-case straight from the DB row spread (like the list items). */
  occasion_id?: number | null;
  gameProfile?: GameProfile | null;
  nodes: Array<{
    stepOrder: number;
    type: string;
    contentNl: string | null;
    contentEn: string | null;
    buttons: Array<{ id: string; titleNl: string; titleEn: string; sentiment?: "positive" | "negative" }>;
    nextRules: Array<{ condition: string; match: string | null; nextStepOrder: number | null }>;
    mediaAssetId?: string | null;
    mediaUrl?: string | null;
    mediaMime?: string | null;
    mediaSpoilerSafe?: boolean;
    segment?: string | null;
    offsetMin?: number;
    slotMode?: string | null;
    pinnedFlowFamilyId?: string | null;
    directionsTarget?: string | null;
    mediaSource?: string | null;
  }>;
}

const INPUT =
  "w-full rounded-novel border border-cream-deep px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-periwinkle";

const EMPTY_NODE: EditorNode = {
  type: "message",
  directionsTarget: "",
  mediaSource: "",
  contentNl: "",
  contentEn: "",
  buttons: [],
  nextStep: "",
  mediaAssetId: null,
  mediaUrl: null,
  mediaMime: null,
  mediaSpoilerSafe: false,
  segment: "",
  offsetMin: 0,
  slotMode: "",
  pinnedFamily: "",
};

const MEDIA_MIMES = ["image/jpeg", "image/png", "video/mp4"];

/** Exported for the round-trip unit test — this pair encodes the exact server
 *  payload; a silent regression here corrupts saved flows. */
export function toEditorNodes(detail: FlowDetail): EditorNode[] {
  return detail.nodes.map((n) => ({
    type:
      n.type === "buttons"
        ? "buttons"
        : n.type === "game_slot"
          ? "game_slot"
          : n.type === "directions"
            ? "directions"
            : "message",
    directionsTarget: (n.directionsTarget ?? "") as EditorNode["directionsTarget"],
    mediaSource: (n.mediaSource ?? "") as EditorNode["mediaSource"],
    contentNl: n.contentNl ?? "",
    contentEn: n.contentEn ?? "",
    buttons: n.buttons.map((b) => {
      const rule = n.nextRules.find((r) => r.condition === "button_id" && r.match === b.id);
      return {
        id: b.id,
        titleNl: b.titleNl,
        titleEn: b.titleEn,
        goesTo: rule?.nextStepOrder != null ? String(rule.nextStepOrder) : "",
        sentiment: (b.sentiment ?? "") as EditorButton["sentiment"],
      };
    }),
    nextStep: (() => {
      const rule = n.nextRules.find((r) => r.condition === "default");
      return rule?.nextStepOrder != null ? String(rule.nextStepOrder) : "";
    })(),
    mediaAssetId: n.mediaAssetId ?? null,
    mediaUrl: n.mediaUrl ?? null,
    mediaMime: n.mediaMime ?? null,
    mediaSpoilerSafe: n.mediaSpoilerSafe ?? false,
    segment: (n.segment ?? "") as EditorNode["segment"],
    offsetMin: n.offsetMin ?? 0,
    slotMode: (n.slotMode ?? "") as EditorNode["slotMode"],
    pinnedFamily: n.pinnedFlowFamilyId ?? "",
  }));
}

/** Editor state → FlowCreate/FlowUpdate nodes payload (stepOrder = index+1). */
export function toPayloadNodes(nodes: EditorNode[]) {
  return nodes.map((n, i) => ({
    stepOrder: i + 1,
    type: n.type,
    contentNl: n.contentNl.trim() || undefined,
    contentEn: n.contentEn.trim() || undefined,
    ...(n.segment ? { segment: n.segment, offsetMin: n.offsetMin } : {}),
    ...(n.mediaAssetId ? { mediaAssetId: n.mediaAssetId, mediaSpoilerSafe: n.mediaSpoilerSafe } : {}),
    // NOVA-315: mediaSource applies to any node type (twin of directionsTarget,
    // which is nested below because it's directions-only).
    ...(n.mediaSource ? { mediaSource: n.mediaSource } : {}),
    ...(n.type === "game_slot"
      ? {
          slotMode: n.slotMode || "matched",
          ...(n.slotMode === "pinned" && n.pinnedFamily ? { pinnedFlowFamilyId: n.pinnedFamily } : {}),
          nextRules: [],
        }
      : n.type === "directions"
        ? {
            directionsTarget: n.directionsTarget || "next_venue",
            nextRules: [],
          }
      : n.type === "buttons" && n.buttons.length > 0
        ? {
            buttons: n.buttons.map((b) => ({
              id: b.id.trim(),
              titleNl: b.titleNl.trim(),
              titleEn: b.titleEn.trim(),
              ...(b.sentiment ? { sentiment: b.sentiment } : {}),
            })),
            nextRules: n.buttons.map((b) => ({
              condition: "button_id" as const,
              match: b.id.trim(),
              nextStepOrder: b.goesTo === "" ? null : parseInt(b.goesTo, 10),
            })),
          }
        : {
            nextRules: [
              {
                condition: "default" as const,
                match: null,
                nextStepOrder: n.nextStep === "" ? null : parseInt(n.nextStep, 10),
              },
            ],
          }),
  }));
}

/**
 * Content textarea with an insert-variable picker and author-time token
 * validation (comm-flow plan Phase 2). Unknown tokens and pre-reveal venue
 * tokens are surfaced while typing — the worker guardrail stays the backstop.
 */
function TokenTextarea({
  value,
  placeholder,
  segment,
  offsetMin = 0,
  isDayof,
  lang,
  onLangChange,
  onChange,
  testId,
}: {
  value: string;
  placeholder: string;
  /** Day-of nodes: the node's segment (drives the spoiler check). */
  segment: "" | Segment;
  /** Day-of nodes: negative = fires before the anchor (stricter spoiler rule). */
  offsetMin?: number;
  isDayof: boolean;
  /** When set, a NL/EN toggle renders in the field header (operator: language
   *  belongs on the message field, not the page header). */
  lang?: "nl" | "en";
  onLangChange?: (l: "nl" | "en") => void;
  onChange: (v: string) => void;
  testId?: string;
}) {
  const { t, i18n } = useTranslation();
  const ref = useRef<HTMLTextAreaElement>(null);
  const labelLang = i18n.language === "en" ? "labelEn" : "labelNl";

  const insertToken = (key: string) => {
    const token = `{{${key}}}`;
    const el = ref.current;
    const start = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? value.length;
    onChange(value.slice(0, start) + token + value.slice(end));
    el?.focus();
  };

  const unknown = unknownFlowTokens(value);
  const spoilers = isDayof
    ? flowTokenSegmentIssues(value, (segment || "reveal") as Segment, offsetMin)
    : [];
  // Games can fire pre-reveal (at_confirmation) — venue tokens get a soft warning.
  const gameVenueWarn =
    !isDayof &&
    FLOW_TOKENS.some((s) => s.minRevealed > 0 && value.includes(`{{${s.key}}}`));

  return (
    <div className="space-y-1">
      {lang && onLangChange && (
        <div className="flex items-center justify-end gap-1" role="tablist" aria-label={t("admin.flows.langTabs")}>
          {(["nl", "en"] as const).map((lng) => (
            <button
              key={lng}
              type="button"
              role="tab"
              aria-selected={lang === lng}
              data-testid={`field-lang-${lng}`}
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                lang === lng ? "bg-violet text-white" : "bg-cream-deep text-ink-soft"
              }`}
              onClick={() => onLangChange(lng)}
            >
              {lng.toUpperCase()}
            </button>
          ))}
        </div>
      )}
      <textarea
        ref={ref}
        className={INPUT}
        rows={6}
        placeholder={placeholder}
        value={value}
        data-testid={testId}
        onChange={(e) => onChange(e.target.value)}
      />
      <div className="flex flex-wrap items-center gap-2">
        <select
          className="rounded-novel border border-cream-deep px-2 py-1 text-xs text-ink-soft"
          value=""
          aria-label={t("admin.flows.insertVariable")}
          data-testid={testId ? `${testId}-token-picker` : undefined}
          onChange={(e) => {
            if (e.target.value) insertToken(e.target.value);
            e.target.value = "";
          }}
        >
          <option value="">{t("admin.flows.insertVariable")}</option>
          {FLOW_TOKENS.map((tok) => (
            <option key={tok.key} value={tok.key}>
              {tok[labelLang]} — {`{{${tok.key}}}`}
            </option>
          ))}
        </select>
        {unknown.length > 0 && (
          <span className="text-xs text-red-500" data-testid={testId ? `${testId}-unknown` : undefined}>
            {t("admin.flows.unknownToken", { tokens: unknown.join(", ") })}
          </span>
        )}
        {spoilers.length > 0 && (
          <span className="text-xs text-red-500" data-testid={testId ? `${testId}-spoiler` : undefined}>
            {t("admin.flows.spoilerToken", { tokens: spoilers.join(", ") })}
          </span>
        )}
        {gameVenueWarn && <span className="text-xs text-magenta">{t("admin.flows.gameVenueTokenWarn")}</span>}
      </div>
    </div>
  );
}

/** Blocking token issues across all nodes: unknown tokens anywhere; spoiler
 *  conflicts on day-of nodes. Exported for tests. */
export function nodesHaveTokenIssues(nodes: EditorNode[], isDayof: boolean): boolean {
  return nodes.some((n) => {
    if (n.type === "game_slot") return false;
    const seg = (n.segment || "reveal") as Segment;
    return [n.contentNl, n.contentEn].some(
      (c) =>
        unknownFlowTokens(c).length > 0 ||
        (isDayof && flowTokenSegmentIssues(c, seg, n.offsetMin).length > 0),
    );
  });
}

export function GameEditor({
  flowId,
  createKind = "game",
  themeId,
  customShape,
  audienceType,
  games = [],
  onDone,
  onCancel,
}: {
  flowId: string | null; // null = create
  /** Kind for NEW flows: game (default), dayof_theme or dayof_custom (Flows tab). */
  createKind?: "game" | "dayof_theme" | "dayof_custom";
  /** dayof_theme create: the themed_experiences preset this flow belongs to. */
  themeId?: number;
  /** dayof_custom create: which booking shape this template serves. */
  customShape?: "activity" | "restaurant" | "activity_restaurant" | "restaurant_activity";
  /** Day-of create: who the flow set is for (couple = dispatch fallback). */
  audienceType?: "couple" | "friends" | "colleagues";
  /** Active games (for pinned game_slot picks). */
  games?: FlowListItem[];
  onDone: () => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const isEdit = flowId !== null;

  const detailQuery = useQuery<{ flow: FlowDetail }>({
    queryKey: ["admin", "flow-detail", flowId ?? ""],
    queryFn: () => api.get(`/admin/flows/${flowId!}`),
    enabled: isEdit,
  });
  const flow = detailQuery.data?.flow;

  // Kind is immutable server-side; day-of flows get the segment-lane editor.
  const kind = flow?.kind ?? createKind;
  const isDayof = kind === "dayof_custom" || kind === "dayof_theme";

  const [name, setName] = useState(flow?.name ?? "");
  const [trigger, setTrigger] = useState(flow?.trigger ?? (isDayof ? "adhoc" : "booking_confirmed"));
  const [active, setActive] = useState(flow?.active ?? true);
  // Editable start time (canvas redesign): the first message fires here.
  const [revealTime, setRevealTime] = useState(flow?.revealTime ?? "09:00");
  // Occasion association (operator 2026-07-22): stored on the flow for future
  // dispatch — NOT a selector yet. "" = no association.
  const [occasionId, setOccasionId] = useState(
    flow?.occasion_id != null ? String(flow.occasion_id) : "",
  );
  const taxonomyQuery = useQuery<{
    occasions: Array<{ occasion_id: number; name: string; slug: string | null }>;
  }>({
    queryKey: ["browse", "taxonomy"],
    queryFn: () => api.get("/browse/taxonomy"),
    enabled: isDayof,
  });
  const occasions = taxonomyQuery.data?.occasions ?? [];
  // One language at a time (operator feedback 2026-07-11) — both languages
  // stay in state; the tab only controls which fields render.
  const [editorLang, setEditorLang] = useState<"nl" | "en">("nl");
  // Day-of canvas: cards collapse to compact diagram nodes; click to edit.
  const [expanded, setExpanded] = useState<Set<number>>(() => new Set(flowId === null ? [0] : []));
  const toggleExpanded = (i: number) =>
    setExpanded((s) => {
      const next = new Set(s);
      if (next.has(i)) next.delete(i);
      else next.add(i);
      return next;
    });
  const [nodes, setNodes] = useState<EditorNode[]>(
    flow ? toEditorNodes(flow) : [{ ...EMPTY_NODE, ...(isDayof ? { segment: "reveal" as const } : {}) }],
  );
  const [feedback, setFeedback] = useState<{ msg: string; ok: boolean } | null>(null);
  // Flows v2 game-matching profile (kind='game' only — this editor only
  // authors games; day-of flows get the canvas editor in Phase 4).
  const [axes, setAxes] = useState<AxisValues>({ ...NEUTRAL_AXES });
  const [timingTags, setTimingTags] = useState<string[]>([]);
  const [priority, setPriority] = useState(5);
  const [gameType, setGameType] = useState<string>("quiz");
  const [attachedActivityId, setAttachedActivityId] = useState("");
  const [attachedRestaurantId, setAttachedRestaurantId] = useState("");

  useEffect(() => {
    if (!flow) return;
    setName(flow.name);
    setTrigger(flow.trigger);
    setActive(flow.active);
    setRevealTime(flow.revealTime ?? "09:00");
    setOccasionId(flow.occasion_id != null ? String(flow.occasion_id) : "");
    setNodes(toEditorNodes(flow));
    const p = flow.gameProfile;
    if (p) {
      setAxes(
        toAxisValues({
          active_calm: p.axisActiveCalm,
          handson_spectator: p.axisHandsonSpectator,
          novelty_comfort: p.axisNoveltyComfort,
          heady_sensory: p.axisHeadySensory,
          lively_intimate: p.axisLivelyIntimate,
        }),
      );
      setTimingTags(p.timingTags);
      setPriority(p.priority);
      setGameType(p.gameType);
      setAttachedActivityId(p.attachedActivityId != null ? String(p.attachedActivityId) : "");
      setAttachedRestaurantId(p.attachedRestaurantId != null ? String(p.attachedRestaurantId) : "");
    }
  }, [detailQuery.data]);

  const mutation = useMutation<unknown, Error, void>({
    mutationFn: () => {
      const gameProfile = {
        axisActiveCalm: axes.active_calm,
        axisHandsonSpectator: axes.handson_spectator,
        axisNoveltyComfort: axes.novelty_comfort,
        axisHeadySensory: axes.heady_sensory,
        axisLivelyIntimate: axes.lively_intimate,
        timingTags,
        priority,
        gameType,
        ...(attachedActivityId.trim() !== "" ? { attachedActivityId: Number(attachedActivityId) } : {}),
        ...(attachedRestaurantId.trim() !== "" ? { attachedRestaurantId: Number(attachedRestaurantId) } : {}),
      };
      const body = {
        name: name.trim(),
        trigger,
        active,
        // occasionId rides on create AND edit — the re-version path carries it
        // over server-side, so sending the editor's current value keeps both
        // paths write-what-you-see.
        ...(isDayof ? { revealTime, occasionId: occasionId === "" ? null : Number(occasionId) } : {}),
        ...(kind === "game" ? { gameProfile } : {}),
        nodes: toPayloadNodes(nodes),
      };
      return isEdit
        ? api.patch(`/admin/flows/${flowId}`, body)
        : api.post("/admin/flows", {
            ...body,
            kind,
            ...(themeId !== undefined ? { themeId } : {}),
            ...(customShape !== undefined ? { customShape } : {}),
            ...(audienceType !== undefined ? { audienceType } : {}),
          });
    },
    onSuccess: () => {
      setFeedback({ msg: t("admin.games.saved"), ok: true });
      void qc.invalidateQueries({ queryKey: ["admin", "flows"] });
      setTimeout(onDone, 600);
    },
    onError: (err) =>
      setFeedback({
        msg: err.message.includes("custom_template_already_active")
          ? t("admin.flows.customExists")
          : t("admin.games.saveError"),
        ok: false,
      }),
  });

  const patchNode = (i: number, patch: Partial<EditorNode>) =>
    setNodes((ns) => ns.map((n, j) => (j === i ? { ...n, ...patch } : n)));

  /** Compact card copy for the collapsed canvas view (active language). */
  const collapsedPreview = (n: EditorNode): string => {
    if (n.type === "game_slot") {
      return `🎲 ${n.slotMode === "pinned" ? t("admin.games.slotPinned") : t("admin.games.slotMatched")}`;
    }
    const content = (editorLang === "nl" ? n.contentNl : n.contentEn).trim();
    const prefix = n.type === "directions" ? "📍 " : n.type === "buttons" ? "🔘 " : "";
    return prefix + (content || t("admin.flows.emptyStep"));
  };

  // Canvas routing arrows (plan D3): solid arrows ONLY for button reply
  // routing — the one edge kind the runtime actually follows. Timeline order
  // is the dashed spine; it is chrome, never stored. Hooks live above the
  // loading early-return (hook-order rule).
  const containerRef = useRef<HTMLDivElement>(null);
  const cardRefs = useRef<Array<HTMLDivElement | null>>([]);
  const [arrowPaths, setArrowPaths] = useState<Array<{ key: string; d: string }>>([]);
  useEffect(() => {
    const c = containerRef.current;
    if (!c) {
      setArrowPaths([]);
      return;
    }
    const crect = c.getBoundingClientRect();
    const paths: Array<{ key: string; d: string }> = [];
    let rail = 0;
    nodes.forEach((n, i) => {
      if (n.type !== "buttons") return;
      for (const g of new Set(n.buttons.map((b) => b.goesTo).filter(Boolean))) {
        const target = parseInt(g, 10) - 1;
        const s = cardRefs.current[i];
        const d = cardRefs.current[target];
        if (target === i || !s || !d) continue;
        const sr = s.getBoundingClientRect();
        const dr = d.getBoundingClientRect();
        const x = crect.width - 4 - (rail % 6) * 7;
        rail++;
        const y1 = sr.top - crect.top + sr.height / 2;
        const y2 = dr.top - crect.top + 14;
        paths.push({
          key: `${i}->${g}`,
          d: `M ${sr.right - crect.left} ${y1} H ${x} V ${y2} H ${dr.right - crect.left + 6}`,
        });
      }
    });
    setArrowPaths(paths);
  }, [nodes, expanded, editorLang]);

  const [uploadingNode, setUploadingNode] = useState<number | null>(null);
  const uploadMedia = async (i: number, file: File) => {
    if (!MEDIA_MIMES.includes(file.type)) {
      setFeedback({ msg: t("admin.games.mediaTypeError"), ok: false });
      return;
    }
    setUploadingNode(i);
    try {
      const resp = await api.postRaw<{ asset: { id: string; url: string; mime: string } }>(
        "/admin/media",
        file,
        file.type,
      );
      patchNode(i, { mediaAssetId: resp.asset.id, mediaUrl: resp.asset.url, mediaMime: resp.asset.mime });
    } catch {
      setFeedback({ msg: t("admin.games.mediaUploadError"), ok: false });
    } finally {
      setUploadingNode(null);
    }
  };

  if (isEdit && detailQuery.isLoading) {
    return (
      <div className="space-y-2 py-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} radius="sm" className="h-8 w-full" />
        ))}
      </div>
    );
  }

  const stepOptions = nodes.map((_, i) => i + 1);
  const tokenIssues = nodesHaveTokenIssues(nodes, isDayof);

  // Day-of canvas: nodes grouped into bands (milestone + its components),
  // each component carrying its ORIGINAL index (patchNode/expanded/refs key
  // off it). Within a band, order by resolved fire time (offset, then
  // insertion) — the editor shows the order the sweep will send in.
  const bandGroups = BANDS.map((band, bandIdx) => {
    const items = nodes
      .map((n, i) => ({ n, i }))
      .filter((x) => SEG_BAND[(x.n.segment || "reveal") as Segment] === bandIdx)
      .sort((a, b) => a.n.offsetMin - b.n.offsetMin || a.i - b.i)
      .map((x, k, arr) => ({ ...x, prevInBand: k > 0 ? arr[k - 1]! : null }));
    return { band, bandIdx, items };
  });

  /** Timing-chip semantics (plan D2): the chip edits this card's delay and
   *  SHIFTS every later card in the same lane by the same amount, so the
   *  gaps between later messages survive — delays compile to anchor offsets,
   *  the runtime stays untouched. Clamped to the Zod offset bounds. */
  const setLaneOffset = (idx: number, newOffset: number) =>
    setNodes((ns) => {
      const base = ns[idx]!;
      const seg = base.segment || "reveal";
      const diff = Math.max(-120, Math.min(600, newOffset)) - base.offsetMin;
      if (diff === 0) return ns;
      return ns.map((n, j) => {
        if ((n.segment || "reveal") !== seg) return n;
        const later =
          j === idx ||
          n.offsetMin > base.offsetMin ||
          (n.offsetMin === base.offsetMin && j > idx);
        return later ? { ...n, offsetMin: Math.max(-120, Math.min(600, n.offsetMin + diff)) } : n;
      });
    });

  /** Add a component in a band — its segment is fixed by the band, and it
   *  opens expanded so the admin can fill it in immediately. */
  const addInBand = (band: Band) => {
    setExpanded((s) => new Set(s).add(nodes.length));
    setNodes((ns) => [...ns, { ...EMPTY_NODE, segment: band.segment }]);
  };

  /** Milestone node above a band: the editable start-time for the first,
   *  a venue/wrap-up marker (from the booking) for the rest. */
  const renderMilestone = (band: Band) =>
    band.milestone === "start" ? (
      <div
        className="relative z-20 flex flex-wrap items-center justify-between gap-2 rounded-novel border border-gold bg-gold/10 px-3 py-2"
        data-testid="milestone-start"
      >
        <span className="text-sm font-semibold text-ink">☀️ {t("admin.flows.milestone.start")}</span>
        <input
          type="time"
          className="rounded-novel border border-gold/60 px-2 py-1 text-sm"
          value={revealTime}
          aria-label={t("admin.flows.milestone.start")}
          data-testid="reveal-time-input"
          onChange={(e) => setRevealTime(e.target.value || "09:00")}
        />
      </div>
    ) : (
      <div
        className="relative z-20 flex items-center gap-2 rounded-novel border border-gold/60 bg-gold/10 px-3 py-1.5"
        data-testid={`milestone-${band.milestone}`}
      >
        <span className="text-sm font-medium text-ink">📍 {t(`admin.flows.milestone.${band.milestone}`)}</span>
        <span className="text-[11px] text-ink-soft">{t("admin.flows.milestoneFromBooking")}</span>
      </div>
    );

  /** Trigger connector before a card: milestone-relative for the first
   *  component in a band, "+N after previous" for the rest. */
  const renderTrigger = (n: EditorNode, i: number, prevInBand: { n: EditorNode; i: number } | null) => (
    <div className="flex flex-col items-center" data-testid={`timing-chip-${i + 1}`}>
      <div className="h-4 w-px bg-cream-deep" aria-hidden />
      <span className="relative z-20 flex items-center gap-1 rounded-full border border-cream-deep bg-white px-3 py-1 text-[11px] text-ink-soft shadow-novel">
        {prevInBand ? (
          <>
            {t("admin.flows.afterPrev")}
            <span>+</span>
            <input
              type="number"
              min={0}
              max={600}
              className="w-14 rounded-novel border border-cream-deep px-1 py-0.5 text-[11px]"
              aria-label={t("admin.games.offsetMin")}
              value={n.offsetMin - prevInBand.n.offsetMin}
              onChange={(e) => {
                const v = Math.max(0, parseInt(e.target.value || "0", 10));
                setLaneOffset(i, prevInBand.n.offsetMin + v);
              }}
            />
            {t("admin.games.minutes")}
          </>
        ) : (
          <>
            <span aria-hidden>⚓</span>
            <input
              type="number"
              min={0}
              max={n.offsetMin < 0 ? 120 : 600}
              className="w-14 rounded-novel border border-cream-deep px-1 py-0.5 text-[11px]"
              aria-label={t("admin.games.offsetMin")}
              value={Math.abs(n.offsetMin)}
              onChange={(e) => {
                const v = Math.max(0, parseInt(e.target.value || "0", 10));
                setLaneOffset(i, n.offsetMin < 0 ? -v : v);
              }}
            />
            {t("admin.games.minutes")}
            <select
              className="rounded-novel border border-cream-deep px-1 py-0.5 text-[11px]"
              aria-label={t("admin.flows.beforeAfter")}
              value={n.offsetMin < 0 ? "before" : "after"}
              onChange={(e) =>
                setLaneOffset(i, e.target.value === "before" ? -Math.abs(n.offsetMin || 10) : Math.abs(n.offsetMin))
              }
            >
              <option value="after">
                {t("admin.flows.afterAnchor", { anchor: t(`admin.flows.anchors.${n.segment || "reveal"}`) })}
              </option>
              <option value="before">
                {t("admin.flows.beforeAnchor", { anchor: t(`admin.flows.anchors.${n.segment || "reveal"}`) })}
              </option>
            </select>
          </>
        )}
      </span>
      <div className="h-4 w-px bg-cream-deep" aria-hidden />
    </div>
  );

  /** A component node card (message / buttons / game_slot / directions).
   *  Collapsed = the copy IS the card; expanded = full config. The segment
   *  is fixed by the band it lives in, so there is no segment picker here. */
  const renderCard = (n: EditorNode, i: number) => (
    <div
      ref={(el) => {
        cardRefs.current[i] = el;
      }}
      className={`relative z-20 space-y-2 rounded-novel border border-cream-deep bg-white p-3 ${
        isDayof ? `border-l-4 ${TYPE_ACCENT[n.type].bar}` : ""
      }`}
      data-testid={`game-node-${i + 1}`}
    >
      {isDayof && !expanded.has(i) ? (
        <button
          type="button"
          className="w-full text-left"
          data-testid={`expand-node-${i + 1}`}
          onClick={() => toggleExpanded(i)}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <span
                className={`mb-1 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${TYPE_ACCENT[n.type].chip}`}
              >
                {TYPE_ACCENT[n.type].icon} {t(`admin.games.${TYPE_ACCENT[n.type].labelKey}`)}
              </span>
              <p
                className="whitespace-pre-line text-sm text-ink"
                style={{ display: "-webkit-box", WebkitLineClamp: 3, WebkitBoxOrient: "vertical", overflow: "hidden" }}
              >
                {collapsedPreview(n)}
              </p>
            </div>
            <span className="shrink-0 text-xs text-periwinkle underline">{t("admin.games.edit")}</span>
          </div>
          {n.type === "buttons" && n.buttons.length > 0 && (
            <p className="mt-1 text-xs text-ink-soft">
              {n.buttons.map((b) => `[${(editorLang === "nl" ? b.titleNl : b.titleEn) || b.id}]`).join(" ")}
            </p>
          )}
        </button>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {isDayof && (
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${TYPE_ACCENT[n.type].chip}`}
                >
                  {TYPE_ACCENT[n.type].icon} {t(`admin.games.${TYPE_ACCENT[n.type].labelKey}`)}
                </span>
              )}
              <p className="text-xs font-semibold uppercase tracking-wide text-ink-soft/70">
                {t("admin.games.step")} {i + 1}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                className="rounded-novel border border-cream-deep px-2 py-1 text-xs"
                value={n.type}
                onChange={(e) =>
                  patchNode(i, {
                    type: e.target.value as EditorNode["type"],
                    buttons:
                      e.target.value === "buttons" && n.buttons.length === 0
                        ? [{ id: `btn_yes_${i + 1}`, titleNl: "", titleEn: "", goesTo: "", sentiment: "" as const }]
                        : n.buttons,
                    ...(e.target.value === "game_slot" && !n.slotMode ? { slotMode: "matched" as const } : {}),
                    ...(e.target.value === "directions" && !n.directionsTarget
                      ? { directionsTarget: "next_venue" as const }
                      : {}),
                  })
                }
              >
                <option value="message">{t("admin.games.typeMessage")}</option>
                <option value="buttons">{t("admin.games.typeButtons")}</option>
                {isDayof && <option value="game_slot">{t("admin.games.typeGameSlot")}</option>}
                {isDayof && <option value="directions">{t("admin.games.typeDirections")}</option>}
              </select>
              {isDayof && (
                <button
                  type="button"
                  className="text-xs text-periwinkle underline hover:no-underline"
                  data-testid={`collapse-node-${i + 1}`}
                  onClick={() => toggleExpanded(i)}
                >
                  {t("admin.flows.collapse")}
                </button>
              )}
              {nodes.length > 1 && (
                <button
                  type="button"
                  className="text-xs text-red-500 underline hover:no-underline"
                  onClick={() => {
                    setExpanded((s) => {
                      const next = new Set<number>();
                      for (const idx of s) {
                        if (idx < i) next.add(idx);
                        else if (idx > i) next.add(idx - 1);
                      }
                      return next;
                    });
                    setNodes((ns) => ns.filter((_, j) => j !== i));
                  }}
                >
                  {t("admin.games.removeStep")}
                </button>
              )}
            </div>
          </div>
          {n.type === "directions" ? (
            <div className="space-y-2" data-testid={`directions-${i + 1}`}>
              <div className="flex flex-wrap items-center gap-2 text-xs text-ink-soft">
                <span>📍 {t("admin.flows.directionsHint")}</span>
                <select
                  className="rounded-novel border border-cream-deep px-2 py-1 text-xs"
                  value={n.directionsTarget || "next_venue"}
                  aria-label={t("admin.flows.directionsTarget")}
                  onChange={(e) =>
                    patchNode(i, { directionsTarget: e.target.value as EditorNode["directionsTarget"] })
                  }
                >
                  <option value="next_venue">{t("admin.flows.targetNext")}</option>
                  <option value="first_venue">{t("admin.flows.targetFirst")}</option>
                  <option value="second_venue">{t("admin.flows.targetSecond")}</option>
                </select>
              </div>
              <TokenTextarea
                value={editorLang === "nl" ? n.contentNl : n.contentEn}
                placeholder={t(editorLang === "nl" ? "admin.games.contentNl" : "admin.games.contentEn")}
                segment={n.segment}
                offsetMin={n.offsetMin}
                isDayof={isDayof}
                lang={editorLang}
                onLangChange={setEditorLang}
                testId={`node-content-${editorLang}-${i + 1}`}
                onChange={(v) => patchNode(i, editorLang === "nl" ? { contentNl: v } : { contentEn: v })}
              />
            </div>
          ) : n.type === "game_slot" ? (
            <div className="flex flex-wrap items-center gap-3 text-sm" data-testid={`game-slot-${i + 1}`}>
              <span className="text-xs text-ink-soft">{t("admin.games.slotHint")}</span>
              <select
                className="rounded-novel border border-cream-deep px-2 py-1 text-xs"
                value={n.slotMode || "matched"}
                aria-label={t("admin.games.slotMode")}
                onChange={(e) => patchNode(i, { slotMode: e.target.value as EditorNode["slotMode"] })}
              >
                <option value="matched">{t("admin.games.slotMatched")}</option>
                <option value="pinned">{t("admin.games.slotPinned")}</option>
              </select>
              {n.slotMode === "pinned" && (
                <select
                  className="rounded-novel border border-cream-deep px-2 py-1 text-xs"
                  value={n.pinnedFamily}
                  aria-label={t("admin.games.slotPinnedGame")}
                  onChange={(e) => patchNode(i, { pinnedFamily: e.target.value })}
                >
                  <option value="">{t("admin.games.slotPickGame")}</option>
                  {games
                    .filter((g) => g.family_id)
                    .map((g) => (
                      <option key={g.id} value={g.family_id!}>
                        {g.name}
                      </option>
                    ))}
                </select>
              )}
            </div>
          ) : (
            <>
              <TokenTextarea
                value={editorLang === "nl" ? n.contentNl : n.contentEn}
                placeholder={t(editorLang === "nl" ? "admin.games.contentNl" : "admin.games.contentEn")}
                segment={n.segment}
                offsetMin={n.offsetMin}
                isDayof={isDayof}
                lang={editorLang}
                onLangChange={setEditorLang}
                testId={`node-content-${editorLang}-${i + 1}`}
                onChange={(v) => patchNode(i, editorLang === "nl" ? { contentNl: v } : { contentEn: v })}
              />
              <div className="flex flex-wrap items-center gap-3 text-xs" data-testid={`node-media-${i + 1}`}>
                {n.mediaUrl ? (
                  <>
                    {n.mediaMime?.startsWith("image/") ? (
                      <img src={n.mediaUrl} alt="" className="h-10 w-10 rounded object-cover" />
                    ) : (
                      <span className="rounded bg-cream-deep px-2 py-1 font-mono">🎞 mp4</span>
                    )}
                    <label className="flex items-center gap-1 text-ink">
                      <input
                        type="checkbox"
                        className="h-3.5 w-3.5 accent-violet"
                        checked={n.mediaSpoilerSafe}
                        onChange={(e) => patchNode(i, { mediaSpoilerSafe: e.target.checked })}
                      />
                      {t("admin.games.mediaSpoilerSafe")}
                    </label>
                    <button
                      type="button"
                      className="text-red-500 underline hover:no-underline"
                      onClick={() => patchNode(i, { mediaAssetId: null, mediaUrl: null, mediaMime: null, mediaSpoilerSafe: false })}
                    >
                      {t("admin.games.mediaRemove")}
                    </button>
                  </>
                ) : (
                  <label className="cursor-pointer text-periwinkle underline hover:no-underline">
                    {uploadingNode === i ? t("admin.games.mediaUploading") : t("admin.games.mediaAdd")}
                    <input
                      type="file"
                      className="hidden"
                      accept={MEDIA_MIMES.join(",")}
                      disabled={uploadingNode !== null}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) void uploadMedia(i, file);
                        e.target.value = "";
                      }}
                    />
                  </label>
                )}
              </div>
              {isDayof && (
                <div className="flex flex-wrap items-center gap-2 text-xs text-ink-soft" data-testid={`media-source-${i + 1}`}>
                  <span>🖼 {t("admin.flows.mediaSourceHint")}</span>
                  <select
                    className="rounded-novel border border-cream-deep px-2 py-1 text-xs"
                    value={n.mediaSource || ""}
                    aria-label={t("admin.flows.mediaSource")}
                    onChange={(e) => patchNode(i, { mediaSource: e.target.value as EditorNode["mediaSource"] })}
                  >
                    <option value="">{t("admin.flows.mediaSourceNone")}</option>
                    <option value="first_venue">{t("admin.flows.targetFirst")}</option>
                    <option value="second_venue">{t("admin.flows.targetSecond")}</option>
                    <option value="next_venue">{t("admin.flows.targetNext")}</option>
                  </select>
                </div>
              )}
              {n.type === "buttons" ? (
                <div className="space-y-2">
                  {n.buttons.map((b, bi) => (
                    <div key={bi} className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      <input
                        className={INPUT}
                        placeholder={t("admin.games.buttonId")}
                        value={b.id}
                        onChange={(e) =>
                          patchNode(i, {
                            buttons: n.buttons.map((x, xj) => (xj === bi ? { ...x, id: e.target.value } : x)),
                          })
                        }
                      />
                      <input
                        className={INPUT}
                        placeholder={t(editorLang === "nl" ? "admin.games.buttonNl" : "admin.games.buttonEn")}
                        value={editorLang === "nl" ? b.titleNl : b.titleEn}
                        onChange={(e) =>
                          patchNode(i, {
                            buttons: n.buttons.map((x, xj) =>
                              xj === bi
                                ? editorLang === "nl"
                                  ? { ...x, titleNl: e.target.value }
                                  : { ...x, titleEn: e.target.value }
                                : x,
                            ),
                          })
                        }
                      />
                      <select
                        className={INPUT}
                        value={b.goesTo}
                        aria-label={t("admin.games.goesTo")}
                        onChange={(e) =>
                          patchNode(i, {
                            buttons: n.buttons.map((x, xj) => (xj === bi ? { ...x, goesTo: e.target.value } : x)),
                          })
                        }
                      >
                        <option value="">{t("admin.games.end")}</option>
                        {stepOptions.map((s) => (
                          <option key={s} value={String(s)}>
                            {t("admin.games.goesToStep", { step: s })}
                          </option>
                        ))}
                      </select>
                      <select
                        className={INPUT}
                        value={b.sentiment}
                        aria-label={t("admin.games.sentiment")}
                        onChange={(e) =>
                          patchNode(i, {
                            buttons: n.buttons.map((x, xj) =>
                              xj === bi ? { ...x, sentiment: e.target.value as EditorButton["sentiment"] } : x,
                            ),
                          })
                        }
                      >
                        <option value="">{t("admin.games.sentimentNone")}</option>
                        <option value="positive">{t("admin.games.sentimentPositive")}</option>
                        <option value="negative">{t("admin.games.sentimentNegative")}</option>
                      </select>
                    </div>
                  ))}
                  {n.buttons.length < 3 && (
                    <button
                      type="button"
                      className="text-xs text-periwinkle underline hover:no-underline"
                      onClick={() =>
                        patchNode(i, {
                          buttons: [...n.buttons, { id: `btn_${i + 1}_${n.buttons.length + 1}`, titleNl: "", titleEn: "", goesTo: "", sentiment: "" as const }],
                        })
                      }
                    >
                      {t("admin.games.addButton")}
                    </button>
                  )}
                </div>
              ) : !isDayof ? (
                <label className="block text-sm">
                  <span className="mb-1 block text-xs text-ink-soft/70">{t("admin.games.nextStep")}</span>
                  <select className={INPUT} value={n.nextStep} onChange={(e) => patchNode(i, { nextStep: e.target.value })}>
                    <option value="">{t("admin.games.end")}</option>
                    {stepOptions.map((s) => (
                      <option key={s} value={String(s)}>
                        {t("admin.games.goesToStep", { step: s })}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
            </>
          )}
        </>
      )}
    </div>
  );

  return (
    <form
      data-testid="game-editor"
      className="space-y-4 rounded-novel bg-white p-4 shadow-novel"
      onSubmit={(e) => {
        e.preventDefault();
        setFeedback(null);
        mutation.mutate();
      }}
    >
      <div className="flex flex-wrap items-center gap-2">
        <span
          className={`rounded px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${
            kind === "dayof_theme" ? "bg-magenta/10 text-magenta" : kind === "dayof_custom" ? "bg-violet/10 text-violet" : "bg-cream-deep text-ink-soft"
          }`}
          data-testid="editor-kind-badge"
        >
          {kind === "game" ? t("admin.games.sectionGames") : t(`admin.games.kind.${kind}`)}
        </span>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <label className="block text-sm">
          <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-ink-soft/70">
            {t("admin.games.name")}
          </span>
          <input required className={INPUT} value={name} onChange={(e) => setName(e.target.value)} data-testid="game-name" />
        </label>
        {!isDayof && (
          <label className="block text-sm">
            <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-ink-soft/70">
              {t("admin.games.trigger")}
            </span>
            <select className={INPUT} value={trigger} onChange={(e) => setTrigger(e.target.value)}>
              {TRIGGERS.map((tr) => (
                <option key={tr} value={tr}>
                  {t(`admin.games.triggers.${tr}`)}
                </option>
              ))}
            </select>
          </label>
        )}
        {isDayof && (
          <label className="block text-sm">
            <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-ink-soft/70">
              {t("admin.flows.occasionLabel")}
            </span>
            <select
              className={INPUT}
              value={occasionId}
              data-testid="flow-occasion"
              onChange={(e) => setOccasionId(e.target.value)}
            >
              <option value="">{t("admin.flows.occasionNone")}</option>
              {occasions.map((o) => (
                <option key={o.occasion_id} value={String(o.occasion_id)}>
                  {o.slug ? t(`taxonomy.occasion_${o.slug}`, { defaultValue: o.name }) : o.name}
                </option>
              ))}
            </select>
            <span className="mt-1 block text-[11px] text-ink-soft">{t("admin.flows.occasionHint")}</span>
          </label>
        )}
        <label className="flex items-end gap-2 pb-2 text-sm text-ink">
          <input
            type="checkbox"
            className="h-4 w-4 accent-violet"
            checked={active}
            onChange={(e) => setActive(e.target.checked)}
          />
          {t("admin.games.active")}
        </label>
      </div>

      {kind === "game" && (
      <div className="space-y-3 rounded-novel border border-cream-deep p-3" data-testid="game-profile">
        <p className="text-xs font-semibold uppercase tracking-wide text-ink-soft/70">
          {t("admin.games.profileSection")}
        </p>
        <p className="text-xs text-ink-soft">{t("admin.games.profileHint")}</p>
        <AxisSliders values={axes} onChange={setAxes} />
        <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-3">
          <label className="block text-sm">
            <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-ink-soft/70">
              {t("admin.games.gameType")}
            </span>
            <select className={INPUT} value={gameType} onChange={(e) => setGameType(e.target.value)} data-testid="game-type">
              {GAME_TYPES.map((g) => (
                <option key={g} value={g}>
                  {t(`admin.games.types.${g}`)}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm">
            <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-ink-soft/70">
              {t("admin.games.priority")}
            </span>
            <input
              type="number"
              min={0}
              max={10}
              className={INPUT}
              value={priority}
              data-testid="game-priority"
              onChange={(e) => setPriority(Math.max(0, Math.min(10, parseInt(e.target.value || "0", 10))))}
            />
          </label>
          <div className="block text-sm">
            <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-ink-soft/70">
              {t("admin.games.timingTags")}
            </span>
            <div className="flex flex-wrap gap-x-3 gap-y-1">
              {TIMING_TAGS.map((tag) => (
                <label key={tag} className="flex items-center gap-1 text-xs text-ink">
                  <input
                    type="checkbox"
                    className="h-3.5 w-3.5 accent-violet"
                    checked={timingTags.includes(tag)}
                    data-testid={`timing-${tag}`}
                    onChange={(e) =>
                      setTimingTags((tags) =>
                        e.target.checked ? [...tags, tag] : tags.filter((x) => x !== tag),
                      )
                    }
                  />
                  {t(`admin.games.timing.${tag}`)}
                </label>
              ))}
            </div>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="block text-sm">
            <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-ink-soft/70">
              {t("admin.games.attachedActivity")}
            </span>
            <input
              type="number"
              min={1}
              className={INPUT}
              value={attachedActivityId}
              placeholder={t("admin.games.attachedNone")}
              onChange={(e) => {
                setAttachedActivityId(e.target.value);
                if (e.target.value) setAttachedRestaurantId("");
              }}
            />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-ink-soft/70">
              {t("admin.games.attachedRestaurant")}
            </span>
            <input
              type="number"
              min={1}
              className={INPUT}
              value={attachedRestaurantId}
              placeholder={t("admin.games.attachedNone")}
              onChange={(e) => {
                setAttachedRestaurantId(e.target.value);
                if (e.target.value) setAttachedActivityId("");
              }}
            />
          </label>
        </div>
        <p className="text-xs text-ink-soft">{t("admin.games.attachedHint")}</p>
      </div>
      )}

      <div className="relative" ref={containerRef}>
        {isDayof && (
          <>
            <div className="mx-auto flex max-w-3xl flex-wrap items-center gap-x-3 gap-y-1 pb-2 text-[11px] text-ink-soft">
              <span className="flex items-center gap-1">
                <span className="inline-block h-2.5 w-2.5 rounded-full bg-gold" aria-hidden />
                {t("admin.flows.legend.milestone")}
              </span>
              <span className="flex items-center gap-1">
                <span className="inline-block h-2.5 w-2.5 rounded-full bg-violet-400" aria-hidden />
                {t("admin.flows.legend.message")}
              </span>
              <span className="flex items-center gap-1">
                <span className="inline-block h-2.5 w-2.5 rounded-full bg-emerald-400" aria-hidden />
                {t("admin.flows.legend.gameSlot")}
              </span>
              <span className="flex items-center gap-1">
                <span className="inline-block h-2.5 w-2.5 rounded-full bg-sky-400" aria-hidden />
                {t("admin.flows.legend.directions")}
              </span>
              <span className="flex items-center gap-1">
                <span className="inline-block h-px w-4 bg-ink-soft" aria-hidden />
                {t("admin.flows.legend.trigger")}
              </span>
            </div>
          </>
        )}
        <svg className="pointer-events-none absolute inset-0 z-10 h-full w-full text-periwinkle" aria-hidden>
          <defs>
            <marker id="flow-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
              <path d="M0 0 L8 4 L0 8 z" fill="currentColor" />
            </marker>
          </defs>
          {arrowPaths.map((p) => (
            <path key={p.key} d={p.d} fill="none" stroke="currentColor" strokeWidth="1.5" markerEnd="url(#flow-arrow)" />
          ))}
        </svg>
        <div className={isDayof ? "mx-auto max-w-3xl" : "space-y-2"}>
          {isDayof
            ? bandGroups.map(({ band, items }) => (
                <React.Fragment key={band.milestone}>
                  {renderMilestone(band)}
                  {items.map(({ n, i, prevInBand }) => (
                    <React.Fragment key={i}>
                      {renderTrigger(n, i, prevInBand)}
                      {renderCard(n, i)}
                    </React.Fragment>
                  ))}
                  <div className="flex flex-col items-center">
                    <div className="h-4 w-px bg-cream-deep" aria-hidden />
                    <button
                      type="button"
                      className="py-1 text-xs text-periwinkle underline hover:no-underline"
                      data-testid={`add-in-${band.milestone}`}
                      onClick={() => addInBand(band)}
                    >
                      + {t("admin.flows.addComponent")}
                    </button>
                  </div>
                </React.Fragment>
              ))
            : nodes.map((n, i) => <React.Fragment key={i}>{renderCard(n, i)}</React.Fragment>)}
        </div>
      </div>

      {isDayof && <FlowPreview nodes={nodes} revealTime={revealTime} />}

      <div className="flex flex-wrap items-center gap-2">
        {!isDayof && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setExpanded((s) => new Set(s).add(nodes.length));
              setNodes((ns) => [...ns, { ...EMPTY_NODE }]);
            }}
            data-testid="add-step-btn"
          >
            {t("admin.games.addStep")}
          </Button>
        )}
        <Button
          type="submit"
          variant="primary"
          size="sm"
          loading={mutation.isPending}
          disabled={tokenIssues}
          data-testid="save-game-btn"
        >
          {t("admin.games.save")}
        </Button>
        {tokenIssues && <p className="text-xs text-red-500">{t("admin.flows.tokenIssuesBlock")}</p>}
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          {t("admin.games.cancel")}
        </Button>
        {isEdit && <p className="text-xs text-ink-soft">{t("admin.games.versionNote")}</p>}
        {feedback && (
          <p className={`text-xs ${feedback.ok ? "text-green-600" : "text-red-500"}`}>{feedback.msg}</p>
        )}
      </div>
    </form>
  );
}

export function GamesTab() {
  const { t } = useTranslation();
  const [editor, setEditor] = useState<{
    open: boolean;
    flowId: string | null;
  }>({ open: false, flowId: null });

  const listQuery = useQuery<{ flows: FlowListItem[] }>({
    queryKey: ["admin", "flows"],
    queryFn: () => api.get("/admin/flows"),
  });

  if (listQuery.isLoading) {
    return (
      <div role="status" aria-label={t("common.loading")} className="space-y-2 py-4">
        {Array.from({ length: 3 }).map((_, i) => (
          <Skeleton key={i} radius="md" className="h-12 w-full" />
        ))}
      </div>
    );
  }
  if (listQuery.isError) return <QueryError onRetry={() => void listQuery.refetch()} />;

  const flows = listQuery.data?.flows ?? [];
  const games = flows.filter((f) => !f.kind || f.kind === "game");
  const closeEditor = () => setEditor({ open: false, flowId: null });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-ink-soft">{t("admin.games.subtitle")}</p>
        <Button
          variant="primary"
          size="sm"
          data-testid="new-game-btn"
          onClick={() => setEditor({ open: true, flowId: null })}
        >
          {t("admin.games.newGame")}
        </Button>
      </div>

      {editor.open && (
        <GameEditor
          flowId={editor.flowId}
          createKind="game"
          games={games.filter((g) => g.active)}
          onDone={closeEditor}
          onCancel={closeEditor}
        />
      )}

      {games.length === 0 ? (
        <p className="py-10 text-center font-hand text-lg text-ink-soft">{t("admin.games.empty")}</p>
      ) : (
        <div className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-ink-soft/70">
          {t("admin.games.sectionGames")}
        </p>
        <div className="overflow-x-auto rounded-novel shadow-novel">
          <table className="w-full bg-white text-sm" data-testid="games-table">
            <thead className="bg-cream-deep">
              <tr>
                {["name", "trigger", "steps", "runs", "status", "actions"].map((col) => (
                  <th key={col} className="px-4 py-3 text-left font-semibold text-ink-soft">
                    {t(`admin.games.col.${col}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-cream-deep">
              {games.map((f) => (
                <tr key={f.id} className="hover:bg-cream transition-colors">
                  <td className="px-4 py-3 font-semibold text-ink">{f.name}</td>
                  <td className="px-4 py-3 text-ink-soft">{t(`admin.games.triggers.${f.trigger}`)}</td>
                  <td className="px-4 py-3 text-ink-soft">{f.node_count}</td>
                  <td className="px-4 py-3 text-ink-soft">
                    {f.active_runs} / {f.completed_runs}
                  </td>
                  <td className="px-4 py-3">
                    <Tag>{f.active ? t("admin.games.activeTag") : t("admin.games.inactiveTag")}</Tag>
                  </td>
                  <td className="px-4 py-3">
                    <button
                      className="text-xs text-periwinkle underline hover:no-underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-periwinkle rounded"
                      data-testid={`edit-game-${f.id}`}
                      onClick={() => setEditor({ open: true, flowId: f.id })}
                    >
                      {t("admin.games.edit")}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        </div>
      )}
    </div>
  );
}
