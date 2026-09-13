/**
 * Day-of timer math + refund-decision logic (NOVA-11, PRD §FR-DAYOF-1/2, §FR-BILL-4).
 *
 * Pure & side-effect-free so the timing and idempotency rules are unit-testable
 * without Postgres or a clock. The worker's `/tasks/dayof` handler composes these
 * with the locked booking state machine to drive Fri/Sat-evening transitions and
 * emit append-only auto-refunds.
 */
import { AUTO_REFUND_HOURS, canTransition, type BookingStatus } from "@novel/shared";

/** A Novel evening (activity → dinner → drinks → dessert) runs ~4h (PRD §1.2). */
export const EXPERIENCE_DURATION_HOURS = 4;

/** Hour (Brussels time, 24h) at which the day_of_reveal message is scheduled. */
export const MORNING_REVEAL_HOUR = 9;
/** Default activity duration when booking_slots.confirmed_time carries no duration. */
export const DEFAULT_ACTIVITY_DURATION_MIN = 90;
/** Transit gap (minutes) added after activity ends before restaurant message fires. */
export const TRANSIT_GAP_MIN = 15;
/** Buffer (minutes) after restaurant confirmed_time before the game-offer fires. */
export const SEATED_BUFFER_MIN = 20;

/** How long before start the day-of reminder fires (PRD §FR-DAYOF-1 reveal). */
export const REMINDER_LEAD_HOURS = 3;

/** UTC offset for Europe/Brussels on a calendar date (DST-aware,
 *  deterministic — probed at the date's UTC noon via Intl). */
export function brusselsUtcOffset(date: string): "+01:00" | "+02:00" {
  const probe = new Date(`${date}T12:00:00Z`);
  const part = new Intl.DateTimeFormat("en-US", {
    timeZone: "Europe/Brussels",
    timeZoneName: "longOffset",
  })
    .formatToParts(probe)
    .find((p) => p.type === "timeZoneName")?.value;
  return part?.endsWith("+1:00") || part?.endsWith("+01:00") ? "+01:00" : "+02:00";
}

const HOUR_MS = 3_600_000;
const MINUTE_MS = 60_000;

/** Pre-confirmation states — a booking here has not been locked in yet. */
const PRE_CONFIRMED: readonly BookingStatus[] = [
  "queued",
  "matching",
  "awaiting_approval",
  "approved",
  "contacting",
];

/** Absolute instant the experience starts, from the stored date + start_time_pref. */
export function startInstant(date: string, startTimePref: string | null): Date {
  const time = startTimePref ?? "20:00";
  return new Date(`${date}T${time}:00${brusselsUtcOffset(date)}`);
}

/** Absolute instant the experience is assumed to end (start + duration). */
export function endInstant(date: string, startTimePref: string | null): Date {
  return new Date(startInstant(date, startTimePref).getTime() + EXPERIENCE_DURATION_HOURS * HOUR_MS);
}

/** The 24h-before deadline the auto-refund guarantee keys off (PRD §FR-BILL-4). */
export function autoRefundDeadline(date: string, startTimePref: string | null): Date {
  return new Date(startInstant(date, startTimePref).getTime() - AUTO_REFUND_HOURS * HOUR_MS);
}

/**
 * The booking-status transition that is *due* at `now`, or null if none.
 *  - `confirmed → day_of` once the experience has started (in-progress).
 *  - `day_of → completed` once the experience window has elapsed.
 * Returns only legal next states; the caller still asserts the transition under a
 * row lock so a concurrent write can't make it illegal.
 */
export function dueStatusTransition(
  now: Date,
  status: BookingStatus,
  start: Date,
  end: Date
): BookingStatus | null {
  const t = now.getTime();
  if (status === "confirmed" && t >= start.getTime()) return "day_of";
  if (status === "day_of" && t >= end.getTime()) return "completed";
  return null;
}

/** True when the pre-start reminder should fire (still `confirmed`, within lead window). */
export function isReminderDue(now: Date, status: BookingStatus, start: Date): boolean {
  if (status !== "confirmed") return false;
  const t = now.getTime();
  return t >= start.getTime() - REMINDER_LEAD_HOURS * HOUR_MS && t < start.getTime();
}

export type RefundReason = "unconfirmed_24h" | "cancellation";

export interface RefundDecision {
  reason: RefundReason;
  /** Whether this booking must also be moved to `cancelled` (legal transition checked). */
  shouldCancel: boolean;
}

/**
 * Decide whether `now` qualifies a booking for an auto-refund of its service fee.
 *
 *  - `unconfirmed_24h` (PRD §FR-BILL-4): nothing is confirmed and the 24h-before
 *    deadline has passed → treat as a no-show, refund + cancel. Only when the
 *    state machine still permits `→ cancelled` (terminal/in-progress states skip).
 *  - `cancellation`: an already-`cancelled` booking gets its fee refunded (the
 *    refund row is appended idempotently; no further transition).
 *
 * Returns null when no refund is due. Pure — the actual ledger write + amount come
 * from the DB layer; this only encodes the *when*.
 */
export function refundDecision(
  now: Date,
  status: BookingStatus,
  deadline: Date
): RefundDecision | null {
  if (PRE_CONFIRMED.includes(status)) {
    if (now.getTime() >= deadline.getTime() && canTransition(status, "cancelled")) {
      return { reason: "unconfirmed_24h", shouldCancel: true };
    }
    return null;
  }
  if (status === "cancelled") {
    return { reason: "cancellation", shouldCancel: false };
  }
  return null;
}

/**
 * Deterministic, UNIQUE `provider_ref` for a booking's service-fee refund. One per
 * booking regardless of reason, so the append-only ledger refunds the fee at most
 * once — re-runs of the worker collide on this ref and no-op (idempotency).
 */
export function refundProviderRef(bookingId: number): string {
  return `auto-refund:fee:${bookingId}`;
}

/** A billing_ledger row as needed to compute what is still refundable. */
export interface LedgerEntry {
  type: "charge" | "refund" | "reversal" | "adjustment";
  amount_eur: number | string;
  /** Tolerate extra selected columns (satisfies the db client's row constraint). */
  [key: string]: unknown;
}

/**
 * Net amount still refundable for a booking: total charged minus everything already
 * refunded/reversed. `amount_eur` is always positive in the ledger; `type` carries
 * the sign (PRD §4.5). Returns 0 (never negative) when nothing is owed back, so the
 * caller can skip emitting a meaningless refund.
 */
export function refundableAmount(rows: ReadonlyArray<LedgerEntry>): number {
  let charged = 0;
  let returned = 0;
  for (const r of rows) {
    const amt = Number(r.amount_eur);
    if (!Number.isFinite(amt)) continue;
    if (r.type === "charge") charged += amt;
    else if (r.type === "refund" || r.type === "reversal") returned += amt;
  }
  const net = Math.round((charged - returned) * 100) / 100;
  return net > 0 ? net : 0;
}

// ─── Day-of sequence timer math (NOVA-3871) ────────────────────────────────────

/**
 * Slot-level timing inputs used to compute the sequence schedule.
 * All fields degrade gracefully to null — defaults are applied when absent.
 */
export interface SequenceSlotTimes {
  /** booking_slots.confirmed_time for the activity slot (when known). */
  activityStart?: Date | null;
  /** activities.duration_min (when known). */
  activityDurationMin?: number | null;
  /** booking_slots.confirmed_time for the restaurant slot (when known). */
  restaurantStart?: Date | null;
}

/** Absolute fire instants for each of the 3 scheduled day-of sequence steps. */
export interface SequenceTimes {
  /** step 1 — day_of_reveal: start-of-day reveal + plan + directions to first location. */
  revealAt: Date;
  /** step 2 — dayof_post_activity: after activity + transit to restaurant. */
  postActivityAt: Date;
  /** step 3 — dayof_dinner_game_offer: after seated at restaurant. */
  dinnerGameAt: Date;
}

/**
 * Derive the fire instants for all 3 scheduled day-of sequence steps.
 *
 * Priority order for each step:
 *   1. Use `booking_slots.confirmed_time` (exact partner-confirmed slot) when available.
 *   2. Fall back to `start_time_pref` + fixed offsets when confirmed_time is absent.
 *
 * Pure — no side effects, deterministic given the same inputs, unit-testable.
 */
export function computeSequenceTimes(
  date: string,
  startTimePref: string | null,
  slots: SequenceSlotTimes = {},
): SequenceTimes {
  const expStart = startInstant(date, startTimePref);
  const hourStr = String(MORNING_REVEAL_HOUR).padStart(2, "0");

  // Step 1: fixed morning reveal — gives the couple the day plan before they leave home.
  const revealAt = new Date(`${date}T${hourStr}:00:00${brusselsUtcOffset(date)}`);

  // Step 2: after activity + transit gap.
  const actStart = slots.activityStart ?? expStart;
  const actDurationMin = slots.activityDurationMin ?? DEFAULT_ACTIVITY_DURATION_MIN;
  const postActivityAt = new Date(
    actStart.getTime() + (actDurationMin + TRANSIT_GAP_MIN) * MINUTE_MS,
  );

  // Step 3: after seated at restaurant.
  const restStart = slots.restaurantStart ?? postActivityAt;
  const dinnerGameAt = new Date(restStart.getTime() + SEATED_BUFFER_MIN * MINUTE_MS);

  return { revealAt, postActivityAt, dinnerGameAt };
}
