/**
 * Shared booking-venue loader. Used by the flow routes, orchestrate's
 * confirmed-flow kickoff, and the day-of sweep to resolve a booking's
 * activity/restaurant names + first confirmed leg.
 */
import type { DbQuery } from "../deps.js";
import type { BookingVenues } from "../flow-engine.js";

export async function loadBookingVenues(
  bookingId: number,
  dbQuery: DbQuery
): Promise<BookingVenues> {
  const { rows } = await dbQuery<{
    slot_type: string;
    entity_id: number | null;
    confirmed_time: Date | null;
    activity_name: string | null;
    restaurant_name: string | null;
  }>(
    `SELECT bs.slot_type, bs.matched_entity_id AS entity_id, bs.confirmed_time,
            a.name AS activity_name,
            r.name AS restaurant_name
     FROM booking_slots bs
     LEFT JOIN activities  a ON a.activity_id   = bs.matched_entity_id AND bs.slot_type = 'activity'
     LEFT JOIN restaurants r ON r.restaurant_id = bs.matched_entity_id AND bs.slot_type = 'restaurant'
     WHERE bs.booking_id = $1`,
    [bookingId]
  );
  const venues: BookingVenues = {
    activity_name: null,
    restaurant_name: null,
    first_slot_type: null,
  };
  for (const row of rows) {
    if (row.slot_type === "activity") venues.activity_name = row.activity_name;
    if (row.slot_type === "restaurant") venues.restaurant_name = row.restaurant_name;
  }
  // First leg in confirmed order — same rule as orderLegsByConfirmedTime
  // (confirmed_time ascending, activity-first tiebreak when times are equal
  // or missing). reveal_step is positional, so the guardrail needs this.
  const ordered = [...rows].sort((a, b) => {
    const key = (r: (typeof rows)[number]): number =>
      (r.confirmed_time ? new Date(r.confirmed_time).getTime() : Number.MAX_SAFE_INTEGER) +
      (r.slot_type === "activity" ? 0 : 1);
    return key(a) - key(b);
  });
  const first = ordered[0];
  if (first && (first.slot_type === "activity" || first.slot_type === "restaurant")) {
    venues.first_slot_type = first.slot_type;
  }
  return venues;
}
