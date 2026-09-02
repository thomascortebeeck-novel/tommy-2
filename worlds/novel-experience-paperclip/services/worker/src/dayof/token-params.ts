/**
 * Flow body param assembly (comm-flow plan 2026-07-11, Phase 2).
 *
 * Pure builder shared by the two send paths so token behaviour can't drift:
 *  - day-of sweep (app.ts): materialise-time rendering, leg- and fact-aware;
 *  - flow engine (flowEngine.ts): send-time rendering for game flows via
 *    loadFlowBodyParams (one query per send that contains a {{token}}).
 *
 * Token vocabulary lives in @novel/shared flow-tokens — the editor validates
 * against the same manifest these keys implement.
 */
import type { DbQuery } from "../app.js";
import { haversineKm, travelMinutes } from "../matching/geo.js";
import { formatBookingDate, mapsDirectionsUrl } from "../templates.js";
import { computeAnchors, orderLegsByConfirmedTime, type DayofLegInput } from "./sequence.js";
import { startInstant } from "./schedule.js";
import { loadDayofOffsets, type DayofOffsets } from "./offsets.js";
import type { FlowBodyParams } from "./flow-sequence.js";

/** Copy-ready labels for bookings.weather_hint slugs. */
const WEATHER_LABELS: Record<string, { nl: string; en: string }> = {
  rain: { nl: "regen", en: "rain" },
  cold: { nl: "koud", en: "cold" },
};

/** Copy-ready labels for bookings.occasion slugs (OCCASIONS in shared). */
const OCCASION_LABELS: Record<string, { nl: string; en: string }> = {
  anniversary: { nl: "jullie jubileum", en: "your anniversary" },
  birthday: { nl: "een verjaardag", en: "a birthday" },
  "first-date": { nl: "een eerste date", en: "a first date" },
  reconciliation: { nl: "tijd voor elkaar", en: "time for each other" },
  "just-because": { nl: "zomaar", en: "just because" },
};

/** HH:mm in the operating timezone for customer copy. */
export function formatClockTime(d: Date, lang: "nl" | "en"): string {
  return new Intl.DateTimeFormat(lang === "nl" ? "nl-BE" : "en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Europe/Brussels",
  }).format(d);
}

export interface FlowParamsContext {
  lang: "nl" | "en";
  firstName: string | null;
  /** Booking date YYYY-MM-DD. */
  date: string;
  startTimePref: string | null;
  occasion: string | null;
  groupSize: number | null;
  weatherHint: string | null;
  themeName: string | null;
  /** Legs already ordered by confirmed time (orderLegsByConfirmedTime). */
  orderedLegs: ReadonlyArray<DayofLegInput>;
  /** Phase 4 travel inputs — user home coords + booking travel mode. */
  homeLat?: number | null;
  homeLng?: number | null;
  travelMode?: "car" | "public" | "walk" | "bike" | null;
  /** The node's own leg (drives next_venue_* / descriptions); null → leg 0. */
  legIndex?: number | null;
  /** Day-of fact sequencing supplies this; engine sends leave it unset. */
  funFact?: string;
  /** Evening anchors — when set, arrival_time_leg1/2 resolve from legStart. */
  anchors?: { legStart: ReadonlyArray<Date> } | null;
}

/** Build the full {{token}} param set for one node render. */
export function buildFlowBodyParams(ctx: FlowParamsContext): FlowBodyParams {
  const { lang, orderedLegs } = ctx;
  const leg = orderedLegs[ctx.legIndex ?? 0];
  const first = orderedLegs[0];
  const second = orderedLegs[1];
  const firstAddress = first?.address ?? undefined;
  const nextAddress = leg?.address ?? undefined;
  const description = (l: DayofLegInput | undefined): string | undefined =>
    (lang === "nl" ? l?.descriptionNl : l?.descriptionEn) ?? undefined;

  return {
    first_venue_name: first?.name ?? undefined,
    first_venue_address: firstAddress,
    first_venue_maps_url: firstAddress ? mapsDirectionsUrl(firstAddress) : undefined,
    first_venue_description: description(first),
    second_venue_name: second?.name ?? undefined,
    second_venue_description: description(second),
    next_venue_name: leg?.name ?? undefined,
    next_venue_address: nextAddress,
    next_venue_maps_url: nextAddress ? mapsDirectionsUrl(nextAddress) : undefined,
    fun_fact: ctx.funFact,
    user_name: ctx.firstName ?? undefined,
    booking_date: formatBookingDate(ctx.date, lang),
    start_time: ctx.startTimePref ?? "20:00",
    theme_name: ctx.themeName ?? undefined,
    occasion: ctx.occasion ? (OCCASION_LABELS[ctx.occasion]?.[lang] ?? ctx.occasion.replace(/-/g, " ")) : undefined,
    group_size: ctx.groupSize != null ? String(ctx.groupSize) : undefined,
    weather_hint: ctx.weatherHint ? WEATHER_LABELS[ctx.weatherHint]?.[lang] : undefined,
    arrival_time_leg1: ctx.anchors?.legStart[0] ? formatClockTime(ctx.anchors.legStart[0], lang) : undefined,
    arrival_time_leg2: ctx.anchors?.legStart[1] ? formatClockTime(ctx.anchors.legStart[1], lang) : undefined,
    travel_minutes: estMinutes({ lat: ctx.homeLat, lng: ctx.homeLng }, first, ctx.travelMode),
    next_venue_travel_minutes:
      (ctx.legIndex ?? 0) === 0
        ? estMinutes({ lat: ctx.homeLat, lng: ctx.homeLng }, first, ctx.travelMode)
        : estMinutes(orderedLegs[(ctx.legIndex ?? 0) - 1], leg, ctx.travelMode),
  };
}

/** Whole-minute haversine travel estimate between two points; undefined when
 *  either side lacks coordinates (the token then renders empty). */
function estMinutes(
  from: { lat?: number | null; lng?: number | null } | undefined,
  to: { lat?: number | null; lng?: number | null } | undefined,
  mode: "car" | "public" | "walk" | "bike" | null | undefined,
): string | undefined {
  if (from?.lat == null || from?.lng == null || to?.lat == null || to?.lng == null) return undefined;
  const km = haversineKm({ lat: from.lat, lng: from.lng }, { lat: to.lat, lng: to.lng });
  return String(Math.max(1, Math.round(travelMinutes(km, mode ?? "bike"))));
}

type ParamsBookingRow = {
  date: string;
  start_time_pref: string | null;
  occasion: string | null;
  group_size: number | null;
  weather_hint: string | null;
  home_lat: number | null;
  home_lng: number | null;
  travel_mode: "car" | "public" | "walk" | "bike" | null;
  first_name: string | null;
  theme_name: string | null;
};

type ParamsSlotRow = {
  slot_type: "activity" | "restaurant";
  confirmed_time: string | null;
  name: string | null;
  address: string | null;
  duration_min: number | null;
  description_nl: string | null;
  description_en: string | null;
  lat: number | null;
  lng: number | null;
};

/**
 * Load booking context and build params for a flow-engine send. One booking
 * query + one slots query — called only for node content that contains a
 * {{token}}. Engine sends are per-reply, so this stays cheap.
 */
export async function loadFlowBodyParams(
  dbQuery: DbQuery,
  bookingId: number,
  lang: "nl" | "en",
  offsets: DayofOffsets = loadDayofOffsets(),
): Promise<FlowBodyParams> {
  const [{ rows: bookingRows }, { rows: slotRows }] = await Promise.all([
    dbQuery<ParamsBookingRow>(
      `SELECT b.date::text AS date, b.start_time_pref, b.occasion, b.group_size,
              b.weather_hint, b.home_lat, b.home_lng, b.travel_mode,
              u.first_name, t.name AS theme_name
         FROM bookings b
         JOIN users u ON u.user_id = b.user_id
         LEFT JOIN themed_experiences t ON t.theme_id = b.theme_id
        WHERE b.booking_id = $1`,
      [bookingId],
    ),
    dbQuery<ParamsSlotRow>(
      `SELECT bs.slot_type, bs.confirmed_time,
              CASE WHEN bs.slot_type = 'activity' THEN a.name ELSE r.name END AS name,
              CASE WHEN bs.slot_type = 'activity' THEN a.address ELSE r.address END AS address,
              a.duration_min,
              CASE WHEN bs.slot_type = 'activity' THEN a.description_nl ELSE r.description_nl END AS description_nl,
              CASE WHEN bs.slot_type = 'activity' THEN a.description_en ELSE r.description_en END AS description_en,
              CASE WHEN bs.slot_type = 'activity' THEN a.lat ELSE r.lat END AS lat,
              CASE WHEN bs.slot_type = 'activity' THEN a.lng ELSE r.lng END AS lng
         FROM booking_slots bs
         LEFT JOIN activities a
           ON a.activity_id = bs.matched_entity_id AND bs.slot_type = 'activity'
         LEFT JOIN restaurants r
           ON r.restaurant_id = bs.matched_entity_id AND bs.slot_type = 'restaurant'
        WHERE bs.booking_id = $1 AND bs.matched_entity_id IS NOT NULL`,
      [bookingId],
    ),
  ]);

  const b = bookingRows[0];
  if (!b) return {};

  const legs: DayofLegInput[] = slotRows
    .filter((r) => r.slot_type === "activity" || r.slot_type === "restaurant")
    .map((r) => ({
      slotType: r.slot_type,
      name: r.name,
      address: r.address,
      funFact: null,
      confirmedTime: r.confirmed_time ? new Date(r.confirmed_time) : null,
      durationMin: r.duration_min,
      descriptionNl: r.description_nl,
      descriptionEn: r.description_en,
      lat: r.lat,
      lng: r.lng,
    }));
  const orderedLegs = orderLegsByConfirmedTime(legs, startInstant(b.date, b.start_time_pref));

  return buildFlowBodyParams({
    lang,
    firstName: b.first_name,
    date: b.date,
    startTimePref: b.start_time_pref,
    occasion: b.occasion,
    groupSize: b.group_size,
    weatherHint: b.weather_hint,
    themeName: b.theme_name,
    orderedLegs,
    homeLat: b.home_lat,
    homeLng: b.home_lng,
    travelMode: b.travel_mode,
    legIndex: 0,
    anchors:
      orderedLegs.length > 0
        ? computeAnchors(orderedLegs, b.date, b.start_time_pref, offsets, b.travel_mode)
        : null,
  });
}
