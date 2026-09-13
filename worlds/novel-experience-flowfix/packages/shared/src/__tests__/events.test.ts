import { describe, expect, it } from "vitest";
import {
  DROP_OFF_AT,
  DROP_OFF_EVENTS,
  ENTRY_EVENTS,
  FUNNEL_AGGREGATION_SQL,
  FUNNEL_STEPS,
  FunnelEvent,
  FunnelEventProps,
  PII_FORBIDDEN_PROP_KEYS,
  buildFunnelEventInsert,
  summarizeFunnel,
  type FunnelCountInput
} from "../events";

describe("funnel telemetry taxonomy (NOVA-12)", () => {
  it("has 5 forward steps, 4 drop-off events, and 1 entry event", () => {
    expect(FUNNEL_STEPS).toHaveLength(5);
    expect(DROP_OFF_EVENTS).toHaveLength(4);
    expect(ENTRY_EVENTS).toHaveLength(1);
  });

  it("maps every drop-off event to a forward step it failed to reach", () => {
    for (const drop of DROP_OFF_EVENTS) {
      expect(FUNNEL_STEPS).toContain(DROP_OFF_AT[drop]);
    }
  });
});

describe("FunnelEvent schema (PII-light contract)", () => {
  it("accepts a well-formed event and defaults props to {}", () => {
    const parsed = FunnelEvent.parse({ eventType: "quiz_completed", locale: "nl" });
    expect(parsed.props).toEqual({});
    expect(parsed.locale).toBe("nl");
  });

  it("rejects an unknown event type", () => {
    expect(() => FunnelEvent.parse({ eventType: "nope", locale: "en" })).toThrow();
  });

  it("rejects a non-locale language", () => {
    expect(() => FunnelEvent.parse({ eventType: "quiz_completed", locale: "fr" })).toThrow();
  });

  it("rejects PII-leaking prop keys (case-insensitive) at the schema boundary", () => {
    for (const key of PII_FORBIDDEN_PROP_KEYS) {
      expect(() => FunnelEventProps.parse({ [key]: "x" })).toThrow(/PII-light/);
      // upper-cased variant must also be blocked
      expect(() => FunnelEventProps.parse({ [key.toUpperCase()]: "x" })).toThrow();
    }
  });

  it("allows PII-light scalar props (reason codes, variant tags)", () => {
    const props = FunnelEventProps.parse({ reason: "cold_feet", attempt: 2, retried: true });
    expect(props).toEqual({ reason: "cold_feet", attempt: 2, retried: true });
  });
});

describe("buildFunnelEventInsert", () => {
  it("builds a parameterized append-only INSERT with ordered values", () => {
    const insert = buildFunnelEventInsert({
      eventType: "booking_created",
      locale: "en",
      bookingId: 42,
      variant: "quiz_v2",
      props: { source: "browse" }
    });
    expect(insert.text).toContain("INSERT INTO funnel_events");
    expect(insert.text).toContain("$5::jsonb");
    expect(insert.text).not.toMatch(/\$\{|\bVALUES\s*\(['"]/); // no interpolated literals
    expect(insert.values).toEqual([
      "booking_created",
      "en",
      42,
      "quiz_v2",
      JSON.stringify({ source: "browse" })
    ]);
  });

  it("coerces absent bookingId/variant to null and defaults props", () => {
    const insert = buildFunnelEventInsert({ eventType: "quiz_completed", locale: "nl", props: {} });
    expect(insert.values[2]).toBeNull();
    expect(insert.values[3]).toBeNull();
    expect(insert.values[4]).toBe("{}");
  });

  it("throws on an invalid event rather than emitting bad SQL", () => {
    expect(() =>
      buildFunnelEventInsert({ eventType: "bogus", locale: "nl" } as never)
    ).toThrow();
  });
});

describe("FUNNEL_AGGREGATION_SQL", () => {
  it("tallies all entry, forward-step, and drop-off event types, grouped by (locale, variant)", () => {
    for (const evt of [...ENTRY_EVENTS, ...FUNNEL_STEPS, ...DROP_OFF_EVENTS]) {
      expect(FUNNEL_AGGREGATION_SQL).toContain(`event_type = '${evt}'`);
    }
    expect(FUNNEL_AGGREGATION_SQL).toContain("GROUP BY locale, variant");
  });
});

describe("summarizeFunnel", () => {
  const row = (over: Partial<FunnelCountInput> = {}): FunnelCountInput => ({
    locale: "nl",
    variant: null,
    quiz_started: 0,
    quiz_completed: 0,
    booking_created: 0,
    booking_paid: 0,
    match_succeeded: 0,
    booking_confirmed: 0,
    quiz_rejected: 0,
    booking_rejected: 0,
    match_no_availability: 0,
    booking_cancelled: 0,
    ...over
  });

  it("derives step-to-step conversion and abandonment rates rounded to 4 dp", () => {
    const out = summarizeFunnel([
      row({ quiz_started: 200, quiz_completed: 100, booking_created: 50, booking_paid: 25, match_succeeded: 20, booking_confirmed: 10, quiz_rejected: 20 })
    ])[0]!;
    expect(out.conversion.startToQuiz).toBe(0.5);      // 100/200
    expect(out.conversion.quizToBook).toBe(0.5);       // 50/100
    expect(out.conversion.bookToPaid).toBe(0.5);       // 25/50
    expect(out.conversion.paidToMatch).toBe(0.8);      // 20/25
    expect(out.conversion.matchToConfirm).toBe(0.5);   // 10/20
    expect(out.conversion.overall).toBe(0.1);           // 10/100
    expect(out.abandonment.atQuiz).toBe(rateOf(20, 120));
  });

  it("returns null (not NaN/Infinity) when a denominator is zero", () => {
    const out = summarizeFunnel([row()])[0]!;
    expect(out.conversion.startToQuiz).toBeNull();
    expect(out.conversion.quizToBook).toBeNull();
    expect(out.conversion.bookToPaid).toBeNull();
    expect(out.conversion.paidToMatch).toBeNull();
    expect(out.conversion.overall).toBeNull();
    expect(out.abandonment.atQuiz).toBeNull();
  });

  it("coerces string counts (Postgres ::int comes back as string|number) and bad values to 0", () => {
    const out = summarizeFunnel([row({ quiz_completed: "100", booking_created: "40", booking_paid: "x" as never })])[0]!;
    expect(out.counts.quiz_completed).toBe(100);
    expect(out.conversion.quizToBook).toBe(0.4);
    expect(out.counts.booking_paid).toBe(0);
  });

  it("preserves variant null vs value and passes locale through", () => {
    const out = summarizeFunnel([row({ locale: "en", variant: "v2" }), row({ locale: "nl" })]);
    expect(out[0]!.variant).toBe("v2");
    expect(out[1]!.variant).toBeNull();
    expect(out[0]!.locale).toBe("en");
  });
});

function rateOf(n: number, d: number): number {
  return Math.round((n / d) * 10000) / 10000;
}
