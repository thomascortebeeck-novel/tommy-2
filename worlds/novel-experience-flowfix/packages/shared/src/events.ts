/**
 * Funnel telemetry event schema (NOVA-12).
 *
 * Single-sourced, typed contract for the booking funnel — quiz → book → match →
 * confirm — plus the drop-off points where users abandon. Emitted by the API and
 * worker, persisted append-only to `funnel_events`, and aggregated for
 * conversion / abandonment analytics.
 *
 * Design rules:
 *  - PII-light: no names, emails, phones, addresses or coordinates. Only enums,
 *    internal ids, locale, an A/B variant tag and scalar props. `PII_FORBIDDEN_PROP_KEYS`
 *    is enforced at the schema boundary so a leak is a validation error, not a review miss.
 *  - locale-tagged + variant-tagged so funnels are A/B-testable (group by locale, variant).
 */
import { z } from "zod";
import { Language } from "./schemas";

/* --------------------------- event taxonomy --------------------------- */

/** Top-of-funnel entry events — tracked separately from conversion steps. */
export const ENTRY_EVENTS = ["quiz_started"] as const;
export type EntryEvent = (typeof ENTRY_EVENTS)[number];

/** The five forward funnel steps, in order (quiz→book→pay→match→confirm). */
export const FUNNEL_STEPS = [
  "quiz_completed",
  "booking_created",
  "booking_paid",
  "match_succeeded",
  "booking_confirmed"
] as const;
export type FunnelStep = (typeof FUNNEL_STEPS)[number];

/** Drop-off / abandonment events — one per place a user can leave the funnel. */
export const DROP_OFF_EVENTS = [
  "quiz_rejected",
  "booking_rejected",
  "match_no_availability",
  "booking_cancelled"
] as const;
export type DropOffEvent = (typeof DROP_OFF_EVENTS)[number];

export const FunnelEventType = z.enum([
  "quiz_started",
  "quiz_completed",
  "booking_created",
  "booking_paid",
  "match_succeeded",
  "booking_confirmed",
  "quiz_rejected",
  "booking_rejected",
  "match_no_availability",
  "booking_cancelled"
]);
export type FunnelEventType = z.infer<typeof FunnelEventType>;

/** The funnel step each drop-off event represents a failure to reach. */
export const DROP_OFF_AT: Readonly<Record<DropOffEvent, FunnelStep>> = {
  quiz_rejected: "quiz_completed",
  booking_rejected: "booking_created",
  match_no_availability: "match_succeeded",
  booking_cancelled: "booking_confirmed"
};

/* ------------------------------ payload ------------------------------- */

/** Prop keys that would leak PII — rejected at the schema boundary. */
export const PII_FORBIDDEN_PROP_KEYS = [
  "email",
  "phone",
  "whatsapp",
  "name",
  "first_name",
  "last_name",
  "address",
  "home_address",
  "lat",
  "lng",
  "firebase_uid",
  "notes"
] as const;

const scalar = z.union([z.string().max(200), z.number(), z.boolean()]);

/** Free-form but PII-light scalar bag for A/B-relevant context (reason codes, type, …). */
export const FunnelEventProps = z
  .record(z.string(), scalar)
  .refine(
    (props) =>
      Object.keys(props).every(
        (k) => !(PII_FORBIDDEN_PROP_KEYS as readonly string[]).includes(k.toLowerCase())
      ),
    { message: "funnel event props must be PII-light (no email/phone/name/address/coords)" }
  );
export type FunnelEventProps = z.infer<typeof FunnelEventProps>;

export const FunnelEvent = z.object({
  eventType: FunnelEventType,
  /** Locale the user is in — tag so flows are A/B-testable per language. */
  locale: Language,
  /** Internal booking id (pseudonymous). Absent for pre-booking events (quiz). */
  bookingId: z.number().int().positive().nullable().optional(),
  /** A/B experiment bucket, e.g. "quiz_v2". Null/absent = control. */
  variant: z.string().max(64).nullable().optional(),
  props: FunnelEventProps.default({})
});
export type FunnelEvent = z.infer<typeof FunnelEvent>;

/* --------------------------- persistence ----------------------------- */

export interface SqlInsert {
  readonly text: string;
  readonly values: ReadonlyArray<unknown>;
}

/**
 * Build the parameterized INSERT for one append-only `funnel_events` row.
 * Pure — returns SQL text + ordered values; the caller runs it via its own db
 * client. Keeps the column contract single-sourced across API and worker.
 * Throws if `event` is invalid (caller should treat telemetry as best-effort).
 */
export function buildFunnelEventInsert(event: FunnelEvent): SqlInsert {
  const e = FunnelEvent.parse(event);
  return {
    text:
      "INSERT INTO funnel_events (event_type, locale, booking_id, variant, props) " +
      "VALUES ($1, $2, $3, $4, $5::jsonb)",
    values: [e.eventType, e.locale, e.bookingId ?? null, e.variant ?? null, JSON.stringify(e.props ?? {})]
  };
}

/* --------------------------- aggregation ----------------------------- */

/**
 * Minimal append-only aggregation: one count row per (locale, variant) with a
 * FILTERed tally per event type. Conversion/abandonment rates are derived in
 * `summarizeFunnel` to keep the SQL trivial and div-by-zero out of the database.
 */
export const FUNNEL_AGGREGATION_SQL = [
  "SELECT",
  "  locale,",
  "  variant,",
  "  count(*) FILTER (WHERE event_type = 'quiz_started')::int          AS quiz_started,",
  "  count(*) FILTER (WHERE event_type = 'quiz_completed')::int        AS quiz_completed,",
  "  count(*) FILTER (WHERE event_type = 'booking_created')::int       AS booking_created,",
  "  count(*) FILTER (WHERE event_type = 'booking_paid')::int          AS booking_paid,",
  "  count(*) FILTER (WHERE event_type = 'match_succeeded')::int       AS match_succeeded,",
  "  count(*) FILTER (WHERE event_type = 'booking_confirmed')::int     AS booking_confirmed,",
  "  count(*) FILTER (WHERE event_type = 'quiz_rejected')::int         AS quiz_rejected,",
  "  count(*) FILTER (WHERE event_type = 'booking_rejected')::int      AS booking_rejected,",
  "  count(*) FILTER (WHERE event_type = 'match_no_availability')::int AS match_no_availability,",
  "  count(*) FILTER (WHERE event_type = 'booking_cancelled')::int     AS booking_cancelled",
  "FROM funnel_events",
  "GROUP BY locale, variant",
  "ORDER BY locale, variant"
].join("\n");

/** A raw count row as returned by `FUNNEL_AGGREGATION_SQL` (counts may be string|number). */
export interface FunnelCountInput {
  locale: string;
  variant?: string | null;
  quiz_started: number | string;
  quiz_completed: number | string;
  booking_created: number | string;
  booking_paid: number | string;
  match_succeeded: number | string;
  booking_confirmed: number | string;
  quiz_rejected: number | string;
  booking_rejected: number | string;
  match_no_availability: number | string;
  booking_cancelled: number | string;
}

export interface FunnelSummaryRow {
  locale: string;
  variant: string | null;
  counts: {
    quiz_started: number;
    quiz_completed: number;
    booking_created: number;
    booking_paid: number;
    match_succeeded: number;
    booking_confirmed: number;
    quiz_rejected: number;
    booking_rejected: number;
    match_no_availability: number;
    booking_cancelled: number;
  };
  /** Step-to-step conversion in [0,1]; null when the prior step had no events. */
  conversion: {
    startToQuiz: number | null;
    quizToBook: number | null;
    bookToPaid: number | null;
    paidToMatch: number | null;
    matchToConfirm: number | null;
    overall: number | null;
  };
  /** Abandonment in [0,1] = drop-offs / entrants at that step; null when no entrants. */
  abandonment: {
    atQuiz: number | null;
    atBook: number | null;
    atMatch: number | null;
  };
}

function num(v: number | string | null | undefined): number {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
}

function rate(numerator: number, denominator: number): number | null {
  if (denominator <= 0) return null;
  return Math.round((numerator / denominator) * 10000) / 10000;
}

/**
 * Derive conversion + abandonment rates from raw aggregation rows. Pure and
 * div-by-zero-safe (returns null where there is no denominator).
 */
export function summarizeFunnel(rows: ReadonlyArray<FunnelCountInput>): FunnelSummaryRow[] {
  return rows.map((r) => {
    const counts = {
      quiz_started: num(r.quiz_started),
      quiz_completed: num(r.quiz_completed),
      booking_created: num(r.booking_created),
      booking_paid: num(r.booking_paid),
      match_succeeded: num(r.match_succeeded),
      booking_confirmed: num(r.booking_confirmed),
      quiz_rejected: num(r.quiz_rejected),
      booking_rejected: num(r.booking_rejected),
      match_no_availability: num(r.match_no_availability),
      booking_cancelled: num(r.booking_cancelled)
    };
    return {
      locale: r.locale,
      variant: r.variant ?? null,
      counts,
      conversion: {
        startToQuiz: rate(counts.quiz_completed, counts.quiz_started),
        quizToBook: rate(counts.booking_created, counts.quiz_completed),
        bookToPaid: rate(counts.booking_paid, counts.booking_created),
        paidToMatch: rate(counts.match_succeeded, counts.booking_paid),
        matchToConfirm: rate(counts.booking_confirmed, counts.match_succeeded),
        overall: rate(counts.booking_confirmed, counts.quiz_completed)
      },
      abandonment: {
        atQuiz: rate(counts.quiz_rejected, counts.quiz_completed + counts.quiz_rejected),
        atBook: rate(counts.booking_rejected, counts.booking_created + counts.booking_rejected),
        atMatch: rate(
          counts.match_no_availability,
          counts.match_succeeded + counts.match_no_availability
        )
      }
    };
  });
}
