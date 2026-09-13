import { describe, expect, it, vi } from "vitest";
import { createTelemetryEmitter } from "../emitter";
import type { FunnelEvent } from "../events";

const valid: FunnelEvent = { eventType: "quiz_started", locale: "nl", props: {} };

describe("createTelemetryEmitter", () => {
  it("calls the sink with a parsed, validated event", async () => {
    const sink = vi.fn();
    const { emit } = createTelemetryEmitter({ sink });
    await emit(valid);
    expect(sink).toHaveBeenCalledOnce();
    // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access
    expect((sink.mock.calls[0] as unknown[])[0]).toMatchObject({ eventType: "quiz_started", locale: "nl" });
  });

  it("routes Zod validation failures to onError, not to the sink", async () => {
    const sink = vi.fn();
    const onError = vi.fn();
    const { emit } = createTelemetryEmitter({ sink, onError });
    await emit({ eventType: "not_a_real_event" as never, locale: "nl", props: {} });
    expect(sink).not.toHaveBeenCalled();
    expect(onError).toHaveBeenCalledOnce();
  });

  it("routes sink errors to onError without rethrowing", async () => {
    const onError = vi.fn();
    const boom = new Error("sink exploded");
    const { emit } = createTelemetryEmitter({ sink: () => { throw boom; }, onError });
    await expect(emit(valid)).resolves.toBeUndefined();
    expect(onError).toHaveBeenCalledWith(boom, expect.objectContaining({ eventType: "quiz_started" }));
  });

  it("survives an onError handler that itself throws", async () => {
    const { emit } = createTelemetryEmitter({
      sink: () => { throw new Error("sink boom"); },
      onError: () => { throw new Error("onError boom"); }
    });
    await expect(emit(valid)).resolves.toBeUndefined();
  });

  it("blocks PII-leaking prop keys at the schema boundary (routes to onError)", async () => {
    const sink = vi.fn();
    const onError = vi.fn();
    const { emit } = createTelemetryEmitter({ sink, onError });
    await emit({ eventType: "quiz_completed", locale: "en", props: { email: "x@y.com" } as never });
    expect(sink).not.toHaveBeenCalled();
    expect(onError).toHaveBeenCalledOnce();
  });

  it("configure() replaces the active sink and onError", async () => {
    const first = vi.fn();
    const second = vi.fn();
    const emitter = createTelemetryEmitter({ sink: first });

    await emitter.emit(valid);
    expect(first).toHaveBeenCalledOnce();

    emitter.configure({ sink: second });
    await emitter.emit(valid);
    expect(first).toHaveBeenCalledOnce(); // unchanged
    expect(second).toHaveBeenCalledOnce();
  });

  it("defaults to a console.log sink that never throws", async () => {
    const spy = vi.spyOn(console, "log").mockImplementation(() => {});
    const { emit } = createTelemetryEmitter();
    await expect(emit(valid)).resolves.toBeUndefined();
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });

  it("accepts all valid FunnelEvent types without error", async () => {
    const sink = vi.fn();
    const { emit } = createTelemetryEmitter({ sink });
    const events: FunnelEvent["eventType"][] = [
      "quiz_started", "quiz_completed",
      "booking_created", "booking_paid", "booking_cancelled",
      "match_succeeded", "booking_confirmed",
    ];
    for (const eventType of events) {
      await emit({ eventType, locale: "en", props: {} });
    }
    expect(sink).toHaveBeenCalledTimes(events.length);
  });
});
