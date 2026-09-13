/**
 * Booking state machine — PRD §5. Source of truth for booking lifecycle.
 * Enforced in BOTH the API and the worker before any `bookings.status` write
 * (locked decision §15.2).
 */

export const BOOKING_STATUSES = [
  "queued",
  "matching",
  "awaiting_approval",
  "approved",
  "contacting",
  "confirmed",
  "day_of",
  "completed",
  "no_availability",
  "cancelled"
] as const;

export type BookingStatus = (typeof BOOKING_STATUSES)[number];

/** Legal transitions (PRD §5.2). Terminal states map to an empty set. */
const TRANSITIONS: Readonly<Record<BookingStatus, readonly BookingStatus[]>> = {
  queued: ["matching", "cancelled"],
  matching: ["awaiting_approval", "no_availability", "cancelled"],
  awaiting_approval: ["approved", "cancelled"],
  approved: ["contacting", "cancelled"],
  contacting: ["confirmed", "no_availability", "cancelled"],
  confirmed: ["day_of", "cancelled"],
  day_of: ["completed"],
  completed: [],
  no_availability: [],
  cancelled: []
};

export function isBookingStatus(value: unknown): value is BookingStatus {
  return (
    typeof value === "string" &&
    (BOOKING_STATUSES as readonly string[]).includes(value)
  );
}

/** True iff `from → to` is a legal transition (PRD §5.2). */
export function canTransition(from: BookingStatus, to: BookingStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

export const TERMINAL_STATUSES: readonly BookingStatus[] = BOOKING_STATUSES.filter(
  (s) => TRANSITIONS[s].length === 0
);

/**
 * Assert a transition is legal, else throw. Use at every status-write site so an
 * illegal transition is never persisted (PRD §5.3).
 */
export function assertTransition(from: BookingStatus, to: BookingStatus): void {
  if (!canTransition(from, to)) {
    throw new Error(`Illegal booking transition: ${from} → ${to}`);
  }
}
