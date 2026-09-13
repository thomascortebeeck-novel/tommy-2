/**
 * Flow token manifest — single source of truth for {{token}} placeholders in
 * WhatsApp flow-node copy (comm-flow plan 2026-07-11, Phase 2).
 *
 * Three consumers that must never drift:
 *  - admin editor: insert-variable picker + author-time validation,
 *  - editor preview: example values per language,
 *  - worker renderer: FlowBodyParams keys (services/worker/src/dayof).
 *
 * Spoiler safety: `minRevealed` = how many venues must already be revealed
 * for the token to be safe in copy (0 = always safe). SEGMENT_REVEALED
 * mirrors the resolver's reveal semantics — the 09:00 reveal names venue 1,
 * the between-legs handover names venue 2. The worker's runtime guardrail
 * (checkSurpriseSafe on the rendered body) stays as the backstop.
 */
import { DAYOF_SEGMENTS, type DayofSegment } from "./constants";

export interface FlowTokenSpec {
  /** Placeholder key as written in copy: {{key}}. */
  key: string;
  source: "user" | "booking" | "venue" | "theme" | "computed";
  /** Venues that must be revealed before this token is spoiler-safe. */
  minRevealed: 0 | 1 | 2;
  labelNl: string;
  labelEn: string;
  /** Sample values that drive the editor preview. */
  exampleNl: string;
  exampleEn: string;
}

export const FLOW_TOKENS: readonly FlowTokenSpec[] = [
  { key: "user_name", source: "user", minRevealed: 0, labelNl: "Voornaam", labelEn: "First name", exampleNl: "Lena", exampleEn: "Lena" },
  { key: "booking_date", source: "booking", minRevealed: 0, labelNl: "Datum (uitgeschreven)", labelEn: "Date (spelled out)", exampleNl: "vrijdag 10 juli", exampleEn: "Friday 10 July" },
  { key: "start_time", source: "booking", minRevealed: 0, labelNl: "Startuur", labelEn: "Start time", exampleNl: "20:00", exampleEn: "20:00" },
  { key: "occasion", source: "booking", minRevealed: 0, labelNl: "Gelegenheid", labelEn: "Occasion", exampleNl: "verjaardag", exampleEn: "birthday" },
  { key: "group_size", source: "booking", minRevealed: 0, labelNl: "Aantal personen", labelEn: "Group size", exampleNl: "2", exampleEn: "2" },
  { key: "theme_name", source: "theme", minRevealed: 0, labelNl: "Themanaam", labelEn: "Theme name", exampleNl: "Verhalen in de stad", exampleEn: "Stories in the city" },
  { key: "weather_hint", source: "computed", minRevealed: 0, labelNl: "Weerhint (regen/koud)", labelEn: "Weather hint (rain/cold)", exampleNl: "regen", exampleEn: "rain" },
  { key: "arrival_time_leg1", source: "computed", minRevealed: 0, labelNl: "Aankomstuur locatie 1", labelEn: "Arrival time venue 1", exampleNl: "19:00", exampleEn: "19:00" },
  { key: "arrival_time_leg2", source: "computed", minRevealed: 0, labelNl: "Aankomstuur locatie 2", labelEn: "Arrival time venue 2", exampleNl: "21:00", exampleEn: "21:00" },
  { key: "travel_minutes", source: "computed", minRevealed: 0, labelNl: "Reistijd van thuis naar locatie 1 (min, schatting)", labelEn: "Travel time home to venue 1 (min, estimate)", exampleNl: "12", exampleEn: "12" },
  { key: "next_venue_travel_minutes", source: "computed", minRevealed: 0, labelNl: "Reistijd naar de volgende locatie (min, schatting)", labelEn: "Travel time to the next venue (min, estimate)", exampleNl: "8", exampleEn: "8" },
  { key: "first_venue_name", source: "venue", minRevealed: 1, labelNl: "Naam locatie 1", labelEn: "Venue 1 name", exampleNl: "Atelier Klei en Zo", exampleEn: "Atelier Klei en Zo" },
  { key: "first_venue_address", source: "venue", minRevealed: 1, labelNl: "Adres locatie 1", labelEn: "Venue 1 address", exampleNl: "Kloosterstraat 12, Antwerpen", exampleEn: "Kloosterstraat 12, Antwerp" },
  { key: "first_venue_maps_url", source: "venue", minRevealed: 1, labelNl: "Maps-route naar locatie 1", labelEn: "Maps link to venue 1", exampleNl: "https://www.google.com/maps/dir/…", exampleEn: "https://www.google.com/maps/dir/…" },
  { key: "first_venue_description", source: "venue", minRevealed: 1, labelNl: "Beschrijving locatie 1", labelEn: "Venue 1 description", exampleNl: "Een knus keramiekatelier op het Zuid", exampleEn: "A cosy ceramics studio in the Zuid" },
  { key: "second_venue_name", source: "venue", minRevealed: 2, labelNl: "Naam locatie 2", labelEn: "Venue 2 name", exampleNl: "Camino", exampleEn: "Camino" },
  { key: "second_venue_description", source: "venue", minRevealed: 2, labelNl: "Beschrijving locatie 2", labelEn: "Venue 2 description", exampleNl: "Tapas in een oude drukkerij", exampleEn: "Tapas in an old print shop" },
  { key: "next_venue_name", source: "venue", minRevealed: 0, labelNl: "Naam volgende locatie", labelEn: "Next venue name", exampleNl: "Camino", exampleEn: "Camino" },
  { key: "next_venue_address", source: "venue", minRevealed: 0, labelNl: "Adres volgende locatie", labelEn: "Next venue address", exampleNl: "Nationalestraat 4, Antwerpen", exampleEn: "Nationalestraat 4, Antwerp" },
  { key: "next_venue_maps_url", source: "venue", minRevealed: 0, labelNl: "Maps-route naar volgende locatie", labelEn: "Maps link to next venue", exampleNl: "https://www.google.com/maps/dir/…", exampleEn: "https://www.google.com/maps/dir/…" },
  { key: "fun_fact", source: "venue", minRevealed: 0, labelNl: "Weetje bij deze stop", labelEn: "Fun fact for this stop", exampleNl: "Deze straat was ooit een rivierbedding.", exampleEn: "This street used to be a riverbed." },
];

export const FLOW_TOKEN_KEYS: ReadonlySet<string> = new Set(FLOW_TOKENS.map((t) => t.key));

/**
 * Venues surely revealed once a segment fires, for ANY booking shape the
 * segment exists in (resolver semantics, flowSequence.ts). wrap_up counts as
 * 2: when a second venue exists it is revealed by then; when it doesn't,
 * venue-2 tokens render empty — no leak possible.
 */
export const SEGMENT_REVEALED: Record<DayofSegment, 1 | 2> = {
  reveal: 1,
  before_first: 1,
  during_first_leg: 1,
  during_activity: 1,
  during_restaurant: 1,
  between: 2,
  during_second_leg: 2,
  wrap_up: 2,
};

/** Matches the worker renderer (renderFlowNodeBody) — keep the two in sync. */
export const FLOW_TOKEN_RE = /\{\{\s*([a-z0-9_]+)\s*\}\}/g;

/** Unique token keys as written in a piece of copy. */
export function extractFlowTokens(content: string): string[] {
  const found = new Set<string>();
  for (const m of content.matchAll(FLOW_TOKEN_RE)) found.add(m[1]!);
  return [...found];
}

/** Tokens that exist in copy but not in the manifest (typos vanish silently
 *  at render time, so the editor must reject them). */
export function unknownFlowTokens(content: string): string[] {
  return extractFlowTokens(content).filter((t) => !FLOW_TOKEN_KEYS.has(t));
}

/**
 * Venues surely revealed for a node that fires BEFORE its segment's anchor
 * (negative offset, Phase 4). Conservative: a node 10 min before the reveal
 * has nothing revealed; before the between-legs handover venue 2 is still a
 * secret; before wrap-up both are out (wrap-up anchors after the last leg).
 */
export const SEGMENT_REVEALED_BEFORE_ANCHOR: Record<DayofSegment, 0 | 1 | 2> = {
  reveal: 0,
  before_first: 0,
  during_first_leg: 1,
  during_activity: 1,
  during_restaurant: 1,
  between: 1,
  during_second_leg: 1,
  wrap_up: 2,
};

/**
 * Author-time spoiler check for day-of nodes: known tokens that need more
 * venue reveals than the node's segment guarantees. A negative offset means
 * the node fires before the segment's anchor, so the pre-anchor reveal
 * count applies.
 */
export function flowTokenSegmentIssues(
  content: string,
  segment: DayofSegment,
  offsetMin = 0,
): string[] {
  if (!DAYOF_SEGMENTS.includes(segment)) return [];
  const revealed = offsetMin < 0 ? SEGMENT_REVEALED_BEFORE_ANCHOR[segment] : SEGMENT_REVEALED[segment];
  return extractFlowTokens(content).filter((t) => {
    const spec = FLOW_TOKENS.find((s) => s.key === t);
    return spec !== undefined && spec.minRevealed > revealed;
  });
}
