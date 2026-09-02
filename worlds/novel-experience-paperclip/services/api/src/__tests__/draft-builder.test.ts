/**
 * The draft builder decides WHAT to send. It is pure — no DB, no network — so
 * the decision can be tested without any possibility of a send.
 */
import { describe, it, expect } from "vitest";
import {
  buildPitchDraft,
  pickOutreachEmail,
  bookingRequestFacts,
  type SuggestionForDraft,
} from "../lib/outreach/draft-builder.js";
import type { BookingProfile } from "@novel/shared";

const profile = (over: Partial<BookingProfile> = {}): BookingProfile => ({
  provider: "resengo",
  channel: "web_widget",
  prepayment: { required: false, type: "none" },
  requiredFields: ["date", "time", "partySize", "name"],
  availabilityCheck: { supported: true, method: "widget" },
  contact: { generalEmail: "info@venue.be" },
  probedAt: "2026-08-07T09:00:00Z",
  confidence: 0.9,
  ...over,
});

const suggestion = (over: Partial<SuggestionForDraft> = {}): SuggestionForDraft => ({
  suggestionId: 1,
  name: "Bar Bataf",
  kind: "restaurant",
  city: "Antwerpen",
  partnershipStatus: "unknown",
  bookingProfile: profile(),
  ...over,
});

describe("buildPitchDraft", () => {
  it("drafts for a prepaid venue and names the obstacle in the params", () => {
    const out = buildPitchDraft(
      suggestion({ bookingProfile: profile({ prepayment: { required: true, type: "full", amount: 40 } }) })
    );
    expect(out.action).toBe("draft");
    if (out.action !== "draft") return;
    expect(out.templateId).toBe("partner_pitch_email");
    expect(out.params["prepaymentSeen"]).toBe(true);
  });

  it("drafts for an email-only venue", () => {
    const out = buildPitchDraft(
      suggestion({ bookingProfile: profile({ channel: "email" }) })
    );
    expect(out.action).toBe("draft");
  });

  it("does not pitch a self-service venue — there is nothing to negotiate", () => {
    const out = buildPitchDraft(suggestion());
    expect(out).toEqual({ action: "skip", reason: "already_agreed" });
  });

  it("does not pitch without a probe: a blind pitch wastes the one shot", () => {
    const out = buildPitchDraft(suggestion({ bookingProfile: null }));
    expect(out).toEqual({ action: "skip", reason: "not_probed" });
  });

  it("never re-pitches a venue mid-conversation or already settled", () => {
    for (const [status, reason] of [
      ["pitching", "already_pitching"],
      ["agreed", "already_agreed"],
      ["declined", "declined"],
    ] as const) {
      expect(buildPitchDraft(suggestion({ partnershipStatus: status }))).toEqual({
        action: "skip",
        reason,
      });
    }
  });

  it("skips with a reason when there is no address to write to", () => {
    const out = buildPitchDraft(
      suggestion({ bookingProfile: profile({ channel: "email", contact: {} }) })
    );
    expect(out).toEqual({ action: "skip", reason: "no_email" });
  });
});

describe("pickOutreachEmail", () => {
  it("prefers a reservations inbox over a generic one", () => {
    const s = suggestion({
      bookingProfile: profile({
        contact: { reservationEmail: "reservaties@venue.be", generalEmail: "info@venue.be" },
      }),
    });
    expect(pickOutreachEmail(s)).toBe("reservaties@venue.be");
  });

  it("prefers an admin-entered address over anything the probe found", () => {
    const s = suggestion({ reservationEmail: "chef@venue.be" });
    expect(pickOutreachEmail(s)).toBe("chef@venue.be");
  });
});

describe("bookingRequestFacts", () => {
  const booking = { date: "2026-09-12", time: "19:30", partySize: 2, guestName: "Rosa" };

  it("supplies exactly what the venue's own funnel demanded", () => {
    const { facts } = bookingRequestFacts(
      profile({ requiredFields: ["date", "time", "partySize", "name"] }),
      booking
    );
    expect(facts).toEqual({ date: "2026-09-12", time: "19:30", partySize: 2, name: "Rosa" });
  });

  it("flags a demanded field we cannot supply instead of sending a gap", () => {
    const { unsupported } = bookingRequestFacts(
      profile({ requiredFields: ["date", "partySize", "payment"] }),
      booking
    );
    // Payment is the entire reason we email rather than book. Never auto-supplied.
    expect(unsupported).toContain("payment");
  });

  it("reports a missing time rather than inventing one", () => {
    const { facts, unsupported } = bookingRequestFacts(
      profile({ requiredFields: ["date", "time"] }),
      { date: "2026-09-12", partySize: 2 }
    );
    expect(facts["time"]).toBeUndefined();
    expect(unsupported).toContain("time");
  });
});
