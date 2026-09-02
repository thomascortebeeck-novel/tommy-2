import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Tests for the shared client-side critical alerter (NOVA-269). The endpoint is
 * read from `import.meta.env` at module load, so each test stubs the env, resets
 * the module registry, then dynamically imports a fresh copy of `notifyCritical`.
 */
async function loadNotify(endpoint?: string) {
  vi.resetModules();
  if (endpoint === undefined) {
    vi.stubEnv("VITE_ALERT_ENDPOINT", "");
  } else {
    vi.stubEnv("VITE_ALERT_ENDPOINT", endpoint);
  }
  return (await import("../notify")).notifyCritical;
}

describe("notifyCritical (Slack alerting seam)", () => {
  let consoleError: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    // remove any sendBeacon/fetch stubs we attached to navigator/globalThis
    delete (navigator as { sendBeacon?: unknown }).sendBeacon;
    vi.unstubAllGlobals();
  });

  it("ALWAYS console.errors so a failure is never silently swallowed", async () => {
    const notifyCritical = await loadNotify();
    notifyCritical("booking", new Error("boom"), { id: 7 });
    expect(consoleError).toHaveBeenCalledWith("[notifyCritical] booking: boom", { id: 7 });
  });

  it("stringifies non-Error values and defaults meta to {}", async () => {
    const notifyCritical = await loadNotify();
    notifyCritical("scope", "plain string");
    expect(consoleError).toHaveBeenCalledWith("[notifyCritical] scope: plain string", {});
  });

  it("does not attempt a relay when no endpoint is configured", async () => {
    const beacon = vi.fn();
    Object.defineProperty(navigator, "sendBeacon", { configurable: true, value: beacon });
    const notifyCritical = await loadNotify(); // empty endpoint
    notifyCritical("scope", new Error("x"));
    expect(beacon).not.toHaveBeenCalled();
  });

  it("prefers navigator.sendBeacon when a relay endpoint is set", async () => {
    const beacon = vi.fn();
    Object.defineProperty(navigator, "sendBeacon", { configurable: true, value: beacon });
    const notifyCritical = await loadNotify("https://relay.example/ingest");
    notifyCritical("worker", new Error("down"), { task: "match" });
    expect(beacon).toHaveBeenCalledTimes(1);
    const [url, body] = beacon.mock.calls[0]!;
    expect(url).toBe("https://relay.example/ingest");
    expect(JSON.parse(body as string)).toEqual({
      scope: "worker",
      message: "down",
      meta: { task: "match" },
      source: "web"
    });
  });

  it("falls back to a keepalive fetch when sendBeacon is unavailable", async () => {
    delete (navigator as { sendBeacon?: unknown }).sendBeacon;
    const fetchMock = vi.fn((_url: string, _init?: RequestInit) => Promise.resolve({} as Response));
    vi.stubGlobal("fetch", fetchMock);
    const notifyCritical = await loadNotify("https://relay.example/ingest");
    notifyCritical("api", new Error("502"));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0]!;
    expect(init).toMatchObject({ method: "POST", keepalive: true });
  });

  it("never throws back into the caller even if the relay throws", async () => {
    Object.defineProperty(navigator, "sendBeacon", {
      configurable: true,
      value: vi.fn(() => {
        throw new Error("beacon exploded");
      })
    });
    const notifyCritical = await loadNotify("https://relay.example/ingest");
    expect(() => notifyCritical("scope", new Error("x"))).not.toThrow();
    // the console floor still fired
    expect(consoleError).toHaveBeenCalled();
  });

  it("swallows a rejected keepalive fetch (relay failure is non-fatal)", async () => {
    delete (navigator as { sendBeacon?: unknown }).sendBeacon;
    const fetchMock = vi.fn(() => Promise.reject(new Error("network")));
    vi.stubGlobal("fetch", fetchMock);
    const notifyCritical = await loadNotify("https://relay.example/ingest");
    expect(() => notifyCritical("api", new Error("x"))).not.toThrow();
    await Promise.resolve();
    expect(fetchMock).toHaveBeenCalled();
  });
});
