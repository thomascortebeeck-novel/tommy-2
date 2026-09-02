import type { BookingProfile } from "@novel/shared";
import { needsPartnershipPitch } from "@novel/shared";

/**
 * Turns a probed venue into a staged outreach draft (2026-08-07).
 *
 * Pure: no DB, no network, no sending. The route persists what this returns and
 * an admin dispatches it later. Keeping it pure is deliberate — the send is the
 * one step that must stay behind a human, so the thing that decides WHAT to send
 * is testable without any possibility of sending.
 *
 * See docs/superpowers/specs/2026-08-06-partner-outreach-and-booking-probe-design.md
 */

export interface SuggestionForDraft {
  suggestionId: number;
  name: string;
  kind: "restaurant" | "activity";
  city: string;
  partnershipStatus: string;
  reservationEmail?: string | null;
  bookingProfile?: BookingProfile | null;
}

export type DraftOutcome =
  | {
      action: "draft";
      kind: "pitch";
      toEmail: string;
      templateId: "partner_pitch_email";
      params: Record<string, unknown>;
    }
  | { action: "skip"; reason: SkipReason };

/** Why a venue produced no draft. Each is a different worklist for the admin. */
export type SkipReason =
  | "no_email"
  | "already_agreed"
  | "already_pitching"
  | "declined"
  | "not_probed"
  | "suppressed";

/**
 * The address to write to, in order of how likely it is to be read by someone
 * who can say yes. A reservations inbox beats a generic one; a generic one beats
 * nothing. Returns null when the probe found neither.
 */
export function pickOutreachEmail(s: SuggestionForDraft): string | null {
  const contact = s.bookingProfile?.contact;
  return (
    s.reservationEmail ||
    contact?.reservationEmail ||
    contact?.generalEmail ||
    null
  );
}

/**
 * Decide what (if anything) to send a discovered venue.
 *
 * Deliberately conservative: it drafts ONLY for venues that genuinely need the
 * pitch and that we can actually reach. Everything else becomes a `skip` with a
 * reason, which is how the admin's "needs a human" list gets built — a venue
 * with no address is the one case a person must solve, and it should be visible
 * rather than silently absent.
 */
export function buildPitchDraft(
  s: SuggestionForDraft,
  /** Addresses that have opted out. partner_pitch is MARKETING, so this list is
   *  the opt-out gate — an address here is never written to again. */
  suppressed: ReadonlySet<string> = new Set(),
): DraftOutcome {
  if (s.partnershipStatus === "agreed") return { action: "skip", reason: "already_agreed" };
  if (s.partnershipStatus === "pitching") return { action: "skip", reason: "already_pitching" };
  if (s.partnershipStatus === "declined") return { action: "skip", reason: "declined" };

  // No probe means we do not know what to ask for, or even whether there is
  // anything to ask. Probe first; a pitch written blind wastes the one shot.
  if (!s.bookingProfile) return { action: "skip", reason: "not_probed" };

  // Self-service, no prepayment: nothing to negotiate, so no pitch is owed.
  if (!needsPartnershipPitch(s.bookingProfile)) {
    return { action: "skip", reason: "already_agreed" };
  }

  const toEmail = pickOutreachEmail(s);
  if (!toEmail) return { action: "skip", reason: "no_email" };
  // The opt-out gate. Checked here rather than at dispatch so a suppressed
  // address never even appears in the queue for someone to tick.
  if (suppressed.has(toEmail.toLowerCase())) return { action: "skip", reason: "suppressed" };

  return {
    action: "draft",
    kind: "pitch",
    toEmail,
    templateId: "partner_pitch_email",
    params: {
      venueName: s.name,
      kind: s.kind,
      city: s.city,
      // Names the actual obstacle in the copy rather than a generic ask, which
      // is the difference between "can we partner" and "we noticed you require
      // prepayment, here is why that blocks us".
      prepaymentSeen: s.bookingProfile.prepayment.required === true,
    },
  };
}

/**
 * The facts a booking request must carry, derived from what the venue's own
 * funnel demanded. This is the point of probing: the email arrives with
 * everything already filled in, so nobody has to write back asking.
 *
 * `date`/`time`/`partySize`/`name` come from the booking; contact details are
 * ours. Anything the funnel wanted that we cannot supply is returned in
 * `unsupported` so the admin sees it before dispatch rather than after a reply.
 */
export function bookingRequestFacts(
  profile: BookingProfile | null | undefined,
  booking: { date: string; time?: string; partySize: number; guestName?: string }
): { facts: Record<string, unknown>; unsupported: string[] } {
  const facts: Record<string, unknown> = {};
  const unsupported: string[] = [];
  const required = profile?.requiredFields ?? ["date", "time", "partySize"];

  for (const field of required) {
    switch (field) {
      case "date":
        facts["date"] = booking.date;
        break;
      case "time":
        if (booking.time) facts["time"] = booking.time;
        else unsupported.push("time");
        break;
      case "partySize":
        facts["partySize"] = booking.partySize;
        break;
      case "name":
        facts["name"] = booking.guestName ?? "novel?";
        break;
      case "email":
      case "phone":
        // Ours, not the guest's: the venue talks to us, and the surprise means
        // the guest's details are not handed over before the day.
        facts[field] = "novel?";
        break;
      case "payment":
        // The whole reason we are emailing rather than booking. Never auto-supplied.
        unsupported.push("payment");
        break;
      default:
        unsupported.push(field);
    }
  }

  return { facts, unsupported };
}
