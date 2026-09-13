import { describe, expect, it } from "vitest";
import {
  BOOKING_STATUSES,
  TERMINAL_STATUSES,
  assertTransition,
  canTransition,
  isBookingStatus,
  type BookingStatus
} from "../booking-status";

// Complete legal-edge set from PRD §5.2.
const LEGAL: ReadonlyArray<[BookingStatus, BookingStatus]> = [
  ["queued", "matching"],
  ["queued", "cancelled"],
  ["matching", "awaiting_approval"],
  ["matching", "no_availability"],
  ["matching", "cancelled"],
  ["awaiting_approval", "approved"],
  ["awaiting_approval", "cancelled"],
  ["approved", "contacting"],
  ["approved", "cancelled"],
  ["contacting", "confirmed"],
  ["contacting", "no_availability"],
  ["contacting", "cancelled"],
  ["confirmed", "day_of"],
  ["confirmed", "cancelled"],
  ["day_of", "completed"]
];

describe("booking state machine (PRD §5)", () => {
  it("has exactly the 10 PRD states", () => {
    expect(BOOKING_STATUSES).toHaveLength(10);
  });

  it("allows every legal transition in §5.2", () => {
    for (const [from, to] of LEGAL) {
      expect(canTransition(from, to)).toBe(true);
    }
  });

  it("rejects illegal transitions", () => {
    expect(canTransition("queued", "confirmed")).toBe(false);
    expect(canTransition("completed", "queued")).toBe(false);
    expect(canTransition("awaiting_approval", "confirmed")).toBe(false);
    expect(canTransition("day_of", "cancelled")).toBe(false);
  });

  it("treats completed / no_availability / cancelled as terminal", () => {
    expect(TERMINAL_STATUSES).toEqual(
      expect.arrayContaining(["completed", "no_availability", "cancelled"])
    );
    for (const term of TERMINAL_STATUSES) {
      for (const to of BOOKING_STATUSES) {
        expect(canTransition(term, to)).toBe(false);
      }
    }
  });

  it("never allows an illegal edge across the full matrix except the §5.2 set", () => {
    const legalSet = new Set(LEGAL.map(([f, t]) => `${f}->${t}`));
    for (const from of BOOKING_STATUSES) {
      for (const to of BOOKING_STATUSES) {
        const expected = legalSet.has(`${from}->${to}`);
        expect(canTransition(from, to)).toBe(expected);
      }
    }
  });

  it("assertTransition throws on illegal, passes on legal", () => {
    expect(() => assertTransition("queued", "matching")).not.toThrow();
    expect(() => assertTransition("queued", "confirmed")).toThrow(/Illegal/);
  });

  it("isBookingStatus guards unknown values", () => {
    expect(isBookingStatus("queued")).toBe(true);
    expect(isBookingStatus("nope")).toBe(false);
    expect(isBookingStatus(42)).toBe(false);
  });
});
