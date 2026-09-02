import { describe, it, expect } from "vitest";
import {
  canTransitionPartnership,
  assertPartnershipTransition,
  isPublishable,
} from "../partnership-status";

describe("partnership lifecycle", () => {
  it("lets a self-service venue skip the pitch and go straight to agreed", () => {
    expect(canTransitionPartnership("unknown", "agreed")).toBe(true);
  });

  it("walks the pitch path and both of its dead ends", () => {
    expect(canTransitionPartnership("unknown", "pitching")).toBe(true);
    expect(canTransitionPartnership("pitching", "agreed")).toBe(true);
    expect(canTransitionPartnership("pitching", "declined")).toBe(true);
    expect(canTransitionPartnership("pitching", "unreachable")).toBe(true);
  });

  it("allows a re-pitch later — venues reopen and change hands", () => {
    expect(canTransitionPartnership("declined", "pitching")).toBe(true);
    expect(canTransitionPartnership("unreachable", "pitching")).toBe(true);
  });

  it("rejects a jump from declined straight to agreed", () => {
    expect(canTransitionPartnership("declined", "agreed")).toBe(false);
    expect(() => assertPartnershipTransition("declined", "agreed")).toThrow();
  });

  it("publishes ONLY an agreed venue", () => {
    // The rail: anything else could send a guest somewhere wanting prepayment.
    expect(isPublishable("agreed")).toBe(true);
    for (const s of ["unknown", "pitching", "declined", "unreachable"] as const) {
      expect(isPublishable(s)).toBe(false);
    }
  });
});
