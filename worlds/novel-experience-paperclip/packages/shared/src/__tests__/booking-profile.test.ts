/**
 * The publish rail. `needsPartnershipPitch` and `isAutoBookable` are what stop a
 * guest being sent to a venue that wants money at the door, so they get tests;
 * the rest of the contract is plain data.
 */
import { describe, it, expect } from "vitest";
import {
  isSelfServiceBookable,
  needsPartnershipPitch,
  canCheckAvailability,
  isAutoBookable,
  type BookingProfile,
} from "../booking-profile";

const profile = (over: Partial<BookingProfile> = {}): BookingProfile => ({
  provider: "resengo",
  channel: "web_widget",
  prepayment: { required: false, type: "none" },
  requiredFields: ["date", "time", "partySize", "name", "email"],
  availabilityCheck: { supported: true, method: "widget" },
  contact: {},
  probedAt: "2026-08-07T09:00:00Z",
  confidence: 0.9,
  ...over,
});

describe("booking-profile rails", () => {
  it("treats a widget with no prepayment as self-service, needing no pitch", () => {
    const p = profile();
    expect(isSelfServiceBookable(p)).toBe(true);
    expect(needsPartnershipPitch(p)).toBe(false);
  });

  it("demands a pitch whenever money is taken up front", () => {
    // The core case: a prepaid 'reserve' button is unusable for pay-on-location.
    const p = profile({ prepayment: { required: true, type: "full", amount: 45 } });
    expect(isSelfServiceBookable(p)).toBe(false);
    expect(needsPartnershipPitch(p)).toBe(true);
  });

  it("demands a pitch for email-only and phone-only venues", () => {
    expect(needsPartnershipPitch(profile({ channel: "email" }))).toBe(true);
    expect(needsPartnershipPitch(profile({ channel: "phone" }))).toBe(true);
  });

  it("fails safe on a low-confidence or missing probe", () => {
    // Guessing high is how a guest ends up somewhere that wants cash at the door.
    expect(needsPartnershipPitch(profile({ confidence: 0.4 }))).toBe(true);
    expect(needsPartnershipPitch(null)).toBe(true);
    expect(isAutoBookable(profile({ confidence: 0.4 }))).toBe(false);
  });

  it("never auto-books a funnel that takes payment", () => {
    expect(isAutoBookable(profile())).toBe(true);
    expect(
      isAutoBookable(profile({ prepayment: { required: true, type: "deposit", amount: 20 } }))
    ).toBe(false);
  });

  it("never auto-books an unrecognised provider", () => {
    expect(isAutoBookable(profile({ provider: "own" }))).toBe(false);
    expect(isAutoBookable(profile({ provider: "unknown" }))).toBe(false);
  });

  it("skips the availability check where nothing is published", () => {
    expect(canCheckAvailability(profile())).toBe(true);
    expect(
      canCheckAvailability(profile({ availabilityCheck: { supported: false, method: "none" } }))
    ).toBe(false);
  });
});
