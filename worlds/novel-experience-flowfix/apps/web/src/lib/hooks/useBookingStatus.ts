import { useEffect, useState } from "react";
import { isBookingStatus, type BookingStatus } from "@novel/shared";
import { IS_E2E, readE2EBooking, subscribeE2EBooking } from "../e2e";

/**
 * Firestore is used by exactly this hook (one lazy route), so the SDK — the
 * app's single biggest vendor dependency — loads on first use via a dynamic
 * import of ./firestoreClient instead of riding the first-paint bundle for
 * every visitor. The import promise is memoized by the module system.
 */

export interface RevealSlot {
  slotType: string;
  venueName: string;
  venueAddress: string;
  arrivalTime?: string;
}

export interface BookingDetail {
  id: number;
  type: string;
  status: BookingStatus;
  date: string;
  startTimePref: string;
  groupSize: number;
  budgetTier: number;
  // venue only revealed at day_of (mystery rule)
  venue?: { name: string; address: string } | null;
  // per-slot reveal data (activity + restaurant), only populated at day_of
  revealSlots?: RevealSlot[] | null;
  // non-spoiling rationale chips derived from matching signals (NOVA-270)
  rationaleTag?: string[];
  // NOVA-655: weather hint for the booking status page ("rain" | "cold" | null)
  weatherHint?: "rain" | "cold" | null;
}

interface BookingStatusState {
  booking: BookingDetail | null;
  isLoading: boolean;
  isError: boolean;
}

/**
 * Subscribe to a booking's live status via Firestore realtime (PRD §8.3, v1.1).
 * Replaces the previous `GET /bookings/:id` poll. The Firestore document is the
 * read model the API/worker project to on every status write.
 *
 * Mystery rule (locked): the venue is never surfaced before `day_of`. We strip it
 * client-side regardless of what the document carries, so an early projection can
 * never leak the venue.
 */
/**
 * Project a raw booking document onto the view state, applying the locked
 * mystery rule (venue hidden before `day_of`). Shared by the Firestore path and
 * the E2E seam so both behave identically. `null`/missing/invalid → error.
 */
function projectBooking(
  data: Record<string, unknown> | null | undefined,
  id: string | undefined,
): BookingStatusState {
  if (!data || typeof data !== "object" || !isBookingStatus(data.status)) {
    return { booking: null, isLoading: false, isError: true };
  }

  const status = data.status;
  const rawVenue = data.venue as { name?: unknown; address?: unknown } | undefined | null;
  const venue =
    status === "day_of" && rawVenue
      ? { name: String(rawVenue.name), address: String(rawVenue.address) }
      : null;

  const rawSlots = data.revealSlots;
  const revealSlots: RevealSlot[] | null =
    status === "day_of" && Array.isArray(rawSlots)
      ? rawSlots
          .filter((s): s is Record<string, unknown> => s !== null && typeof s === "object")
          .map((s) => ({
            slotType: String(s.slotType ?? ""),
            venueName: String(s.venueName ?? ""),
            venueAddress: String(s.venueAddress ?? ""),
            ...(s.arrivalTime != null ? { arrivalTime: String(s.arrivalTime) } : {}),
          }))
          .filter((s) => s.venueName)
      : null;

  const rawTags = data.rationaleTag;
  const rationaleTag: string[] | undefined =
    Array.isArray(rawTags)
      ? rawTags.filter((t): t is string => typeof t === "string")
      : undefined;

  const rawHint = data.weatherHint;
  const weatherHint: "rain" | "cold" | null =
    rawHint === "rain" || rawHint === "cold" ? rawHint : null;

  return {
    booking: {
      id: Number(data.id ?? id),
      type: String(data.type ?? ""),
      status,
      date: String(data.date ?? ""),
      startTimePref: String(data.startTimePref ?? ""),
      groupSize: Number(data.groupSize ?? 0),
      budgetTier: Number(data.budgetTier ?? 0),
      venue,
      revealSlots,
      rationaleTag,
      weatherHint,
    },
    isLoading: false,
    isError: false,
  };
}

export function useBookingStatus(id: string | undefined): BookingStatusState {
  const [state, setState] = useState<BookingStatusState>({
    booking: null,
    isLoading: true,
    isError: false,
  });

  useEffect(() => {
    // E2E seam (NOVA-21): subscribe to harness-staged snapshots instead of
    // Firestore, so the suite can drive realtime status transitions live.
    if (IS_E2E) {
      const apply = () => {
        const raw = readE2EBooking();
        if (raw === undefined) {
          setState({ booking: null, isLoading: true, isError: false });
          return;
        }
        setState(projectBooking(raw as Record<string, unknown> | null, id));
      };
      apply();
      return subscribeE2EBooking(apply);
    }

    if (!id) {
      setState({ booking: null, isLoading: false, isError: true });
      return;
    }

    setState({ booking: null, isLoading: true, isError: false });

    let cancelled = false;
    let unsubscribe: (() => void) | null | undefined;

    void import("../firestoreClient").then(
      ({ subscribeBooking }) => {
        if (cancelled) return;
        unsubscribe = subscribeBooking(
          id,
          (snap) => {
            if (!snap.exists()) {
              setState({ booking: null, isLoading: false, isError: true });
              return;
            }
            setState(projectBooking(snap.data() as Record<string, unknown>, id));
          },
          () => setState({ booking: null, isLoading: false, isError: true }),
        );
        // Firestore unconfigured (null) - degrade gracefully.
        if (!unsubscribe) setState({ booking: null, isLoading: false, isError: true });
      },
      () => {
        if (!cancelled) setState({ booking: null, isLoading: false, isError: true });
      },
    );

    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, [id]);

  return state;
}
