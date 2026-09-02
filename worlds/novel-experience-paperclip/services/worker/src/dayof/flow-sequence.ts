/**
 * Flows v2 — day-of flow segment resolver.
 *
 * Pure and side-effect-free: given the booking's legs, the active day-of
 * flow's nodes (each anchored to a typed segment + offset) and the offsets
 * config, it derives when every node fires on THIS booking's real timeline.
 *
 * Segment semantics (spec 2026-07-09 §3):
 *  - during_activity / during_restaurant resolve to whichever leg has that
 *    slot type — restaurant-first evenings work unchanged.
 *  - segments that don't exist for a booking (no second leg, no restaurant…)
 *    are silently skipped: ONE custom template serves 1- and 2-leg bookings.
 *  - per-segment block cap: DAYOF_MAX_BLOCKS_PER_SEGMENT, lowest offsets win
 *    (stable by step_order).
 */
import { DAYOF_MAX_BLOCKS_PER_SEGMENT, type DayofSegment } from "@novel/shared";
import {
  computeAnchors,
  legTransitMs,
  orderLegsByConfirmedTime,
  type DayofLegInput,
} from "./sequence.js";
import { startInstant } from "./schedule.js";
import type { DayofOffsets } from "./offsets.js";
import type { FlowButton, NextRule } from "../flow-engine.js";

/** Subset of a whatsapp_flow_nodes row the resolver needs (snake_case = DB). */
export interface DayofFlowNode {
  id: string;
  step_order: number;
  type: "message" | "buttons" | "delay" | "branch" | "game_slot" | "directions";
  segment: string | null;
  offset_min: number;
  /** directions nodes: which venue the Maps cta link targets (Phase 5). */
  directions_target?: "first_venue" | "second_venue" | "next_venue" | null;
  /** media_source nodes: which matched venue's image to show (twin of directions_target). */
  media_source?: "first_venue" | "second_venue" | "next_venue" | null;
  content_nl: string | null;
  content_en: string | null;
  buttons: FlowButton[] | null;
  next_rules: NextRule[] | null;
  slot_mode: "matched" | "pinned" | null;
  pinned_flow_family_id: string | null;
  /** Joined media_assets fields (Phase 3) — null when the node has no media. */
  media_url?: string | null;
  media_mime?: string | null;
  media_spoiler_safe?: boolean;
}

export interface ResolvedFlowStep {
  node: DayofFlowNode;
  scheduledFor: Date;
  /** The leg this node "belongs to" (drives venue/fun-fact params); null when
   *  the booking has no legs (never happens for matched bookings). */
  legIndex: number | null;
  /** Venues revealed at send time (0/1/2) — feeds the surprise guardrail. */
  revealStepAt: number;
}

const MINUTE_MS = 60_000;

/** Placeholder params available to day-of flow node content. */
export interface FlowBodyParams {
  first_venue_name?: string;
  first_venue_address?: string;
  /** Google Maps directions deep link to the first venue (no API key). */
  first_venue_maps_url?: string;
  second_venue_name?: string;
  next_venue_name?: string;
  next_venue_address?: string;
  /** Google Maps directions deep link to the node's own leg venue. */
  next_venue_maps_url?: string;
  fun_fact?: string;
  user_name?: string;
  /** Human-formatted ("vrijdag 10 juli") — raw YYYY-MM-DD is banned in copy. */
  booking_date?: string;
  start_time?: string;
  /** Phase 2 tokens (flow-tokens manifest in @novel/shared). */
  first_venue_description?: string;
  second_venue_description?: string;
  theme_name?: string;
  occasion?: string;
  group_size?: string;
  weather_hint?: string;
  arrival_time_leg1?: string;
  arrival_time_leg2?: string;
  /** Phase 4: haversine travel estimates (minutes, whole numbers). */
  travel_minutes?: string;
  next_venue_travel_minutes?: string;
}

/**
 * Render a day-of node's content: `{{token}}` placeholders are replaced from
 * params; unknown/missing tokens render empty. Admin-authored content only —
 * this is string substitution, never free-form generation (§24.2).
 */
export function renderFlowNodeBody(content: string, params: FlowBodyParams): string {
  // Keep in sync with FLOW_TOKEN_RE in @novel/shared flow-tokens.
  return content.replace(/\{\{\s*([a-z0-9_]+)\s*\}\}/g, (_m, token: string) => {
    const value = (params as Record<string, string | undefined>)[token];
    return value ?? "";
  });
}

export interface ResolveFlowSequenceInput {
  /** Booking date YYYY-MM-DD. */
  date: string;
  /** bookings.start_time_pref, e.g. "20:00" (null → 20:00). */
  startTimePref: string | null;
  /** Matched legs (any order — sorted internally by confirmed_time). */
  legs: ReadonlyArray<DayofLegInput>;
  nodes: ReadonlyArray<DayofFlowNode>;
  offsets: DayofOffsets;
  /** Booking's travel mode (Phase 4) — drives the travel-aware transit gap. */
  travelMode?: "car" | "public" | "walk" | "bike" | null;
  /** Flow's editable start time HH:MM (canvas redesign); overrides default. */
  revealTime?: string | null;
}

/** Resolve every node of a day-of flow onto the booking's timeline. */
export function resolveFlowSequence(input: ResolveFlowSequenceInput): ResolvedFlowStep[] {
  const { date, startTimePref, offsets } = input;
  const expStart = startInstant(date, startTimePref);
  const legs = orderLegsByConfirmedTime(input.legs, expStart);
  if (legs.length === 0) return [];

  const anchors = computeAnchors(legs, date, startTimePref, offsets, input.travelMode, input.revealTime);
  const last = legs.length - 1;
  const betweenInstant =
    legs.length > 1
      ? new Date(anchors.legEnd[0]!.getTime() + legTransitMs(legs[0], legs[1], offsets, input.travelMode))
      : null;

  /** Segment → [anchor instant, owning leg index]; undefined = segment does
   *  not exist for this booking → nodes in it are skipped. */
  const segmentAnchor = (segment: DayofSegment): [Date, number] | undefined => {
    switch (segment) {
      case "reveal":
      case "before_first":
        return [anchors.revealAt, 0];
      case "during_first_leg":
        return [anchors.legStart[0]!, 0];
      case "during_activity": {
        const k = legs.findIndex((l) => l.slotType === "activity");
        return k === -1 ? undefined : [anchors.legStart[k]!, k];
      }
      case "during_restaurant": {
        const k = legs.findIndex((l) => l.slotType === "restaurant");
        return k === -1 ? undefined : [anchors.legStart[k]!, k];
      }
      case "between":
        return betweenInstant ? [betweenInstant, 1] : undefined;
      case "during_second_leg":
        return legs.length > 1 ? [anchors.legStart[1]!, 1] : undefined;
      case "wrap_up":
        return [new Date(anchors.legEnd[last]!.getTime() + offsets.seatedBufferMs), last];
    }
  };

  /** Venues revealed at instant t: the reveal message names venue 1; the
   *  between-legs handover names venue 2 (1-leg bookings max out at 1). */
  const revealStepAt = (t: Date): number => {
    let step = t.getTime() >= anchors.revealAt.getTime() ? 1 : 0;
    if (betweenInstant && t.getTime() >= betweenInstant.getTime()) step += 1;
    return step;
  };

  // Group by segment, apply the per-segment cap (lowest offsets win, stable
  // by step_order), then schedule.
  const bySegment = new Map<string, DayofFlowNode[]>();
  for (const node of input.nodes) {
    if (!node.segment) continue; // day-of nodes must carry a segment (Zod-enforced)
    const list = bySegment.get(node.segment) ?? [];
    list.push(node);
    bySegment.set(node.segment, list);
  }

  const steps: ResolvedFlowStep[] = [];
  for (const [segment, nodes] of bySegment) {
    const resolved = segmentAnchor(segment as DayofSegment);
    if (!resolved) continue; // segment doesn't exist for this booking
    const [anchor, legIndex] = resolved;
    const kept = [...nodes]
      .sort((a, b) => a.offset_min - b.offset_min || a.step_order - b.step_order)
      .slice(0, DAYOF_MAX_BLOCKS_PER_SEGMENT);
    for (const node of kept) {
      const scheduledFor = new Date(anchor.getTime() + node.offset_min * MINUTE_MS);
      steps.push({ node, scheduledFor, legIndex, revealStepAt: revealStepAt(scheduledFor) });
    }
  }

  // Chronological order (stable for equal instants via step_order).
  return steps.sort(
    (a, b) =>
      a.scheduledFor.getTime() - b.scheduledFor.getTime() ||
      a.node.step_order - b.node.step_order,
  );
}
