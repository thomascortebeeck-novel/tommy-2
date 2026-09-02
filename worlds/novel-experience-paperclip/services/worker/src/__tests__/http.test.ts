/**
 * Unit tests for fetchWithTimeout (review F1).
 *
 * Verifies the shared helper arms an AbortSignal.timeout on every request and
 * that a never-resolving fetch is aborted once the deadline elapses — the
 * property that stops a single hung provider socket from stalling a sweep.
 */
import { describe, it, expect, vi } from "vitest";
import {
  fetchWithTimeout,
  PROVIDER_TIMEOUT_MS,
  WEATHER_TIMEOUT_MS,
  ALERT_TIMEOUT_MS,
} from "../http.js";

describe("fetchWithTimeout", () => {
  it("arms an AbortSignal.timeout on the request and preserves caller init", async () => {
    const spy = vi.fn(async () => ({ ok: true }) as Response);
    await fetchWithTimeout(
      "https://example.test/x",
      { method: "POST", headers: { "X-Test": "1" } },
      1000,
      spy as unknown as typeof fetch,
    );

    expect(spy).toHaveBeenCalledTimes(1);
    const [input, init] = spy.mock.calls[0]! as unknown as [unknown, RequestInit];
    expect(input).toBe("https://example.test/x");
    // caller-supplied fields survive the merge …
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>)["X-Test"]).toBe("1");
    // … and the timeout signal is wired in.
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(init.signal!.aborted).toBe(false);
  });

  it("aborts a never-resolving fetch once the timeout elapses", async () => {
    // Only settles when the injected AbortSignal fires — exactly how a hung
    // socket behaves under undici.
    const neverResolves: typeof fetch = (_input, init) =>
      new Promise<Response>((_resolve, reject) => {
        const signal = init!.signal!;
        signal.addEventListener("abort", () => reject(signal.reason));
      });

    await expect(
      fetchWithTimeout("https://example.test/hang", undefined, 5, neverResolves),
    ).rejects.toMatchObject({ name: "TimeoutError" });
  });

  it("defaults to the global fetch when no impl is injected", async () => {
    const globalSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue({ ok: true } as Response);
    try {
      await fetchWithTimeout("https://example.test/g", undefined, 1000);
      expect(globalSpy).toHaveBeenCalledTimes(1);
      const init = globalSpy.mock.calls[0]![1] as RequestInit;
      expect(init.signal).toBeInstanceOf(AbortSignal);
    } finally {
      globalSpy.mockRestore();
    }
  });

  it("exposes the documented per-category timeout constants", () => {
    expect(PROVIDER_TIMEOUT_MS).toBe(10_000);
    expect(WEATHER_TIMEOUT_MS).toBe(5_000);
    expect(ALERT_TIMEOUT_MS).toBe(5_000);
  });
});
