import { describe, it, expect, beforeEach, vi } from "vitest";
import { track, setAnalyticsSink, resetAnalyticsSink } from "../analytics";
import { acceptAll, rejectNonEssential, __resetConsentForTests } from "../consent";

/**
 * Analytics gating (NOVA-269) — the DoD assertion: events do NOT fire before
 * consent. The sink is the seam a real provider plugs into; here it's a spy, so we
 * can prove the no-op directly (the spy is never called pre-consent), that events
 * flow once opted in, that withdrawing consent re-closes the gate, and that a broken
 * sink is reported through the shared notifier instead of throwing into the caller.
 */
beforeEach(() => {
  localStorage.clear();
  __resetConsentForTests();
  resetAnalyticsSink();
});

describe("analytics consent gate", () => {
  it("does NOT fire events before consent is given", () => {
    const sink = vi.fn();
    setAnalyticsSink(sink);
    const fired = track("page_view", { path: "/" });
    expect(fired).toBe(false);
    expect(sink).not.toHaveBeenCalled();
  });

  it("does NOT fire when the visitor chose essentials-only", () => {
    const sink = vi.fn();
    setAnalyticsSink(sink);
    rejectNonEssential();
    expect(track("page_view")).toBe(false);
    expect(sink).not.toHaveBeenCalled();
  });

  it("fires events once analytics consent is granted", () => {
    const sink = vi.fn();
    setAnalyticsSink(sink);
    acceptAll();
    const fired = track("page_view");
    expect(fired).toBe(true);
    expect(sink).toHaveBeenCalledWith({ name: "page_view", props: undefined });
  });

  it("re-closes the gate after the visitor withdraws to essentials-only", () => {
    const sink = vi.fn();
    setAnalyticsSink(sink);
    acceptAll();
    track("a");
    rejectNonEssential();
    expect(track("b")).toBe(false);
    expect(sink).toHaveBeenCalledTimes(1);
  });

  it("routes a sink failure through the notifier instead of throwing", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    setAnalyticsSink(() => {
      throw new Error("boom");
    });
    acceptAll();
    expect(() => track("x")).not.toThrow();
    expect(track("x")).toBe(false);
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });
});
