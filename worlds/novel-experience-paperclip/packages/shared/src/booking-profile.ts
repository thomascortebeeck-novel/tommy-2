/**
 * Contract for `venue_suggestions.booking_profile` (2026-08-06 outreach pipeline).
 *
 * Produced by the `partner-booking-probe` skill, which walks a venue's reservation
 * funnel WITHOUT submitting anything and records what the funnel actually asks for.
 * Consumed by (a) the admin review drawer, (b) the outreach draft builder — which
 * turns `requiredFields` into the facts an email must carry so the venue never has
 * to write back asking, and (c) the partnership gate, which decides whether a venue
 * needs a pitch before it can be published.
 *
 * This is the difference from `bookingChannelDetails` on the extraction payload:
 * that records a GUESS from the presence of a widget. This records what the funnel
 * demanded when we stepped through it.
 *
 * Plain TS (like venue-extraction) rather than strict Zod — it evolves faster than
 * the DB column, and only a validated subset is ever persisted onto partners.
 */

/** Reservation platforms seen in Antwerp, plus the escape hatches. */
export const BOOKING_PROVIDERS = [
  "zenchef",
  "thefork",
  "resengo",
  "formitable",
  "tablebooker",
  "opentable",
  "guestplan",
  "fareharbor",
  "bokun",
  "eventbrite",
  "own",
  "none",
  "unknown",
] as const;
export type BookingProvider = (typeof BOOKING_PROVIDERS)[number];

/**
 * The vocabulary already on `partners.booking_channel`. Declared locally and NOT
 * re-exported: `schemas.ts` owns the exported `BookingChannel` (a Zod enum with
 * the same members), and exporting a second one collides on the barrel.
 */
type ProbedChannel = "api" | "web_widget" | "email" | "phone" | "walk_in";

/**
 * A field the venue's booking funnel asks for. The outreach email must carry every
 * `requiredFields` entry — that is the whole point of probing.
 */
export const BOOKING_FIELDS = [
  "date",
  "time",
  "partySize",
  "name",
  "email",
  "phone",
  "occasion",
  "notes",
  "experienceType",
  "duration",
  "payment",
] as const;
export type BookingField = (typeof BOOKING_FIELDS)[number];

export interface BookingPrepayment {
  required: boolean;
  type: "none" | "deposit" | "full";
  /** EUR, when the funnel showed a figure. */
  amount?: number;
  refundable?: boolean;
  /** Free-text as published, e.g. "free until 24h before". */
  cancellationWindow?: string;
}

export interface BookingContact {
  /** Address the venue publishes FOR reservations, when distinct from the general one. */
  reservationEmail?: string;
  generalEmail?: string;
  phone?: string;
  /** Where the address came from — an admin auditing a bad send needs this. */
  source?: "booking_page" | "contact_page" | "imprint" | "instagram" | "maps" | "manual";
}

export interface BookingProfile {
  provider: BookingProvider;
  channel: ProbedChannel;
  bookingUrl?: string;
  prepayment: BookingPrepayment;
  /** What the funnel demands. Drives the outreach email's contents. */
  requiredFields: BookingField[];
  optionalFields?: BookingField[];
  partySize?: { min?: number; max?: number };
  leadTime?: { minHours?: number; maxDays?: number };
  availabilityCheck: {
    /** Can we read free/busy without contacting anyone? */
    supported: boolean;
    method: "widget" | "none";
    url?: string;
  };
  contact: BookingContact;
  languages?: string[];
  /** ISO timestamp. Providers change; a stale probe should be re-run. */
  probedAt: string;
  /** 0..1 — how sure the probe is. Below `PROBE_REVIEW_THRESHOLD` the admin must look. */
  confidence: number;
  /** URLs the probe visited, so a reviewer can retrace it. */
  trail?: string[];
  notes?: string;
}

/** Below this, the review drawer flags the profile for a human read. */
export const PROBE_REVIEW_THRESHOLD = 0.6;

/**
 * Can we book this venue with no conversation at all?
 *
 * True only when the funnel is self-service AND takes no money up front — the one
 * case where there is nothing to negotiate, so the venue can be published without
 * a partnership pitch. Everything else (prepay, email-only, phone-only) must clear
 * outreach first; see `needsPartnershipPitch`.
 */
export function isSelfServiceBookable(profile: BookingProfile): boolean {
  return (
    (profile.channel === "web_widget" || profile.channel === "api") &&
    profile.prepayment.required === false
  );
}

/**
 * Does this venue need the partnership pitch before it can go live?
 *
 * The inverse of self-service, plus a confidence floor: a low-confidence probe is
 * treated as "needs a human/pitch" rather than optimistically published, because
 * the cost of being wrong is a guest sent to a venue that wants money up front.
 */
export function needsPartnershipPitch(profile: BookingProfile | null | undefined): boolean {
  if (!profile) return true;
  if (profile.confidence < PROBE_REVIEW_THRESHOLD) return true;
  return !isSelfServiceBookable(profile);
}

/**
 * Is there anything to check before we spend an outreach email?
 *
 * Email-only and phone-only venues publish no availability, so the "check first"
 * step is skipped rather than blocking the send.
 */
export function canCheckAvailability(profile: BookingProfile | null | undefined): boolean {
  return profile?.availabilityCheck?.supported === true;
}

/**
 * The booking agent may drive a funnel end-to-end ONLY when it takes no money and
 * we recognise the provider. A prepaid funnel is never automated: the guest pays on
 * location by design, and an automated card entry is not a thing this product does.
 */
const AUTOMATABLE_PROVIDERS: readonly BookingProvider[] = [
  "zenchef",
  "thefork",
  "resengo",
  "formitable",
  "tablebooker",
];

export function isAutoBookable(profile: BookingProfile | null | undefined): boolean {
  if (!profile) return false;
  if (profile.prepayment.required) return false;
  if (profile.confidence < PROBE_REVIEW_THRESHOLD) return false;
  return AUTOMATABLE_PROVIDERS.includes(profile.provider);
}
