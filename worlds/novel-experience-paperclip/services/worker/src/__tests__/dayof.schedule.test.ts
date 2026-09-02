/**
 * Unit tests for the day-of timer math + refund-decision logic (NOVA-11).
 * Pure functions — no DB, no clock; deterministic via fixed instants.
 */
import { describe, it, expect } from "vitest";
import { AUTO_REFUND_HOURS } from "@novel/shared";
import {
  startInstant,
  endInstant,
  autoRefundDeadline,
  dueStatusTransition,
  isReminderDue,
  refundDecision,
  refundProviderRef,
  refundableAmount,
  computeSequenceTimes,
  EXPERIENCE_DURATION_HOURS,
  REMINDER_LEAD_HOURS,
  MORNING_REVEAL_HOUR,
  DEFAULT_ACTIVITY_DURATION_MIN,
  TRANSIT_GAP_MIN,
  SEATED_BUFFER_MIN,
} from "../dayof/schedule.js";

const DATE = "2026-07-03"; // a Friday in the operating window
const HOUR = 3_600_000;

describe("instant math", () => {
  it("startInstant anchors date+time at Brussels +02:00", () => {
    // 20:00 +02:00 == 18:00 UTC
    expect(startInstant(DATE, "20:00").toISOString()).toBe("2026-07-03T18:00:00.000Z");
  });

  it("defaults to 20:00 when start_time_pref is null", () => {
    expect(startInstant(DATE, null).getTime()).toBe(startInstant(DATE, "20:00").getTime());
  });

  it("endInstant is start + the experience duration", () => {
    const start = startInstant(DATE, "20:00").getTime();
    expect(endInstant(DATE, "20:00").getTime()).toBe(start + EXPERIENCE_DURATION_HOURS * HOUR);
  });

  it("autoRefundDeadline is AUTO_REFUND_HOURS before start", () => {
    const start = startInstant(DATE, "21:00").getTime();
    expect(autoRefundDeadline(DATE, "21:00").getTime()).toBe(start - AUTO_REFUND_HOURS * HOUR);
  });
});

describe("dueStatusTransition", () => {
  const start = startInstant(DATE, "20:00");
  const end = endInstant(DATE, "20:00");

  it("confirmed → day_of at/after start", () => {
    expect(dueStatusTransition(start, "confirmed", start, end)).toBe("day_of");
    expect(dueStatusTransition(new Date(start.getTime() + 60_000), "confirmed", start, end)).toBe("day_of");
  });

  it("confirmed stays put before start", () => {
    expect(dueStatusTransition(new Date(start.getTime() - 60_000), "confirmed", start, end)).toBeNull();
  });

  it("day_of → completed at/after end, not before", () => {
    expect(dueStatusTransition(new Date(end.getTime() - 60_000), "day_of", start, end)).toBeNull();
    expect(dueStatusTransition(end, "day_of", start, end)).toBe("completed");
  });

  it("terminal / unrelated states never transition", () => {
    expect(dueStatusTransition(end, "completed", start, end)).toBeNull();
    expect(dueStatusTransition(start, "cancelled", start, end)).toBeNull();
    expect(dueStatusTransition(start, "queued", start, end)).toBeNull();
  });
});

describe("isReminderDue", () => {
  const start = startInstant(DATE, "20:00");

  it("fires within the lead window while confirmed", () => {
    const inWindow = new Date(start.getTime() - (REMINDER_LEAD_HOURS - 1) * HOUR);
    expect(isReminderDue(inWindow, "confirmed", start)).toBe(true);
  });

  it("does not fire before the lead window, at start, or after start", () => {
    const tooEarly = new Date(start.getTime() - (REMINDER_LEAD_HOURS + 1) * HOUR);
    expect(isReminderDue(tooEarly, "confirmed", start)).toBe(false);
    expect(isReminderDue(start, "confirmed", start)).toBe(false);
    expect(isReminderDue(new Date(start.getTime() + HOUR), "confirmed", start)).toBe(false);
  });

  it("only fires for confirmed bookings", () => {
    const inWindow = new Date(start.getTime() - HOUR);
    expect(isReminderDue(inWindow, "day_of", start)).toBe(false);
    expect(isReminderDue(inWindow, "approved", start)).toBe(false);
  });
});

describe("refundDecision", () => {
  const deadline = autoRefundDeadline(DATE, "20:00");
  const afterDeadline = new Date(deadline.getTime() + HOUR);
  const beforeDeadline = new Date(deadline.getTime() - HOUR);

  it("unconfirmed booking past the 24h deadline → refund + cancel", () => {
    for (const status of ["queued", "matching", "awaiting_approval", "approved", "contacting"] as const) {
      expect(refundDecision(afterDeadline, status, deadline)).toEqual({
        reason: "unconfirmed_24h",
        shouldCancel: true,
      });
    }
  });

  it("unconfirmed booking before the deadline → no refund", () => {
    expect(refundDecision(beforeDeadline, "contacting", deadline)).toBeNull();
  });

  it("a confirmed booking is never auto-refunded by the deadline rule", () => {
    expect(refundDecision(afterDeadline, "confirmed", deadline)).toBeNull();
    expect(refundDecision(afterDeadline, "day_of", deadline)).toBeNull();
  });

  it("a cancelled booking always gets its fee refunded (no further cancel)", () => {
    expect(refundDecision(beforeDeadline, "cancelled", deadline)).toEqual({
      reason: "cancellation",
      shouldCancel: false,
    });
  });

  it("terminal non-cancelled states (completed/no_availability) get nothing", () => {
    expect(refundDecision(afterDeadline, "completed", deadline)).toBeNull();
    expect(refundDecision(afterDeadline, "no_availability", deadline)).toBeNull();
  });
});

describe("refundProviderRef — idempotency key", () => {
  it("is deterministic per booking and distinct across bookings", () => {
    expect(refundProviderRef(42)).toBe("auto-refund:fee:42");
    expect(refundProviderRef(42)).toBe(refundProviderRef(42));
    expect(refundProviderRef(42)).not.toBe(refundProviderRef(43));
  });
});

describe("computeSequenceTimes — day-of sequence (NOVA-3871)", () => {
  const MINUTE = 60_000;

  it("reveals at MORNING_REVEAL_HOUR Brussels time on the booking date", () => {
    const { revealAt } = computeSequenceTimes(DATE, "20:00", {});
    // 9:00 CEST (+02:00) == 7:00 UTC
    expect(revealAt.toISOString()).toBe(`2026-07-03T0${MORNING_REVEAL_HOUR - 2}:00:00.000Z`);
  });

  it("defaults postActivityAt to expStart + activityDuration + transitGap", () => {
    const expStart = startInstant(DATE, "20:00"); // 18:00 UTC
    const { postActivityAt } = computeSequenceTimes(DATE, "20:00", {});
    const expected = new Date(expStart.getTime() + (DEFAULT_ACTIVITY_DURATION_MIN + TRANSIT_GAP_MIN) * MINUTE);
    expect(postActivityAt.getTime()).toBe(expected.getTime());
  });

  it("uses activityStart when confirmed_time is available", () => {
    const activityStart = new Date("2026-07-03T19:00:00.000Z"); // 21:00 CEST
    const { postActivityAt } = computeSequenceTimes(DATE, "20:00", { activityStart });
    const expected = new Date(activityStart.getTime() + (DEFAULT_ACTIVITY_DURATION_MIN + TRANSIT_GAP_MIN) * MINUTE);
    expect(postActivityAt.getTime()).toBe(expected.getTime());
  });

  it("uses activityDurationMin from the DB when available", () => {
    const activityStart = new Date("2026-07-03T18:30:00.000Z");
    const { postActivityAt } = computeSequenceTimes(DATE, "20:00", { activityStart, activityDurationMin: 60 });
    const expected = new Date(activityStart.getTime() + (60 + TRANSIT_GAP_MIN) * MINUTE);
    expect(postActivityAt.getTime()).toBe(expected.getTime());
  });

  it("defaults dinnerGameAt to postActivityAt + seatedBuffer when no restaurantStart", () => {
    const { postActivityAt, dinnerGameAt } = computeSequenceTimes(DATE, "20:00", {});
    expect(dinnerGameAt.getTime()).toBe(postActivityAt.getTime() + SEATED_BUFFER_MIN * MINUTE);
  });

  it("uses restaurantStart (confirmed_time) when available", () => {
    const restaurantStart = new Date("2026-07-03T20:30:00.000Z");
    const { dinnerGameAt } = computeSequenceTimes(DATE, "20:00", { restaurantStart });
    expect(dinnerGameAt.getTime()).toBe(restaurantStart.getTime() + SEATED_BUFFER_MIN * MINUTE);
  });

  it("produces steps in chronological order", () => {
    const { revealAt, postActivityAt, dinnerGameAt } = computeSequenceTimes(DATE, "20:00", {});
    expect(revealAt.getTime()).toBeLessThan(postActivityAt.getTime());
    expect(postActivityAt.getTime()).toBeLessThan(dinnerGameAt.getTime());
  });

  it("null slot fields fall back to defaults without throwing", () => {
    expect(() =>
      computeSequenceTimes(DATE, null, { activityStart: null, activityDurationMin: null, restaurantStart: null })
    ).not.toThrow();
  });
});

describe("refundableAmount", () => {
  it("returns the charge when nothing has been refunded yet", () => {
    expect(refundableAmount([{ type: "charge", amount_eur: "4.99" }])).toBe(4.99);
  });

  it("nets out a prior refund/reversal so re-runs refund nothing", () => {
    expect(
      refundableAmount([
        { type: "charge", amount_eur: 4.99 },
        { type: "refund", amount_eur: 4.99 },
      ])
    ).toBe(0);
    expect(
      refundableAmount([
        { type: "charge", amount_eur: 10 },
        { type: "reversal", amount_eur: 4 },
      ])
    ).toBe(6);
  });

  it("never goes negative and is 0 with no charge", () => {
    expect(refundableAmount([])).toBe(0);
    expect(refundableAmount([{ type: "refund", amount_eur: 5 }])).toBe(0);
  });

  it("ignores non-numeric amounts defensively", () => {
    expect(refundableAmount([{ type: "charge", amount_eur: "oops" }])).toBe(0);
  });
});
