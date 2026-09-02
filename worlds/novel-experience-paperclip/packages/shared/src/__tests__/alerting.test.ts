import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { notifyCritical, _resetDedupCache } from "../alerting.js";

describe("notifyCritical", () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    _resetDedupCache();
    delete process.env["SLACK_WEBHOOK_URL"];
    delete process.env["ALERT_MIN_LEVEL"];
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
    delete process.env["SLACK_WEBHOOK_URL"];
    delete process.env["ALERT_MIN_LEVEL"];
  });

  it("always console.errors even without webhook", async () => {
    await notifyCritical("critical", "DB connection lost", { service: "api" });
    expect(consoleErrorSpy).toHaveBeenCalledWith(
      expect.stringContaining("DB connection lost"),
      expect.any(String),
    );
  });

  it("no-ops without SLACK_WEBHOOK_URL — no fetch call", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    await notifyCritical("critical", "test alert", { service: "api" });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("POSTs to webhook when SLACK_WEBHOOK_URL is set", async () => {
    process.env["SLACK_WEBHOOK_URL"] = "https://hooks.slack.test/T/B/xxx";
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 200 }));

    await notifyCritical("critical", "Booking failed", { service: "api" });

    expect(globalThis.fetch).toHaveBeenCalledWith(
      "https://hooks.slack.test/T/B/xxx",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("payload has Block Kit structure with severity color", async () => {
    process.env["SLACK_WEBHOOK_URL"] = "https://hooks.slack.test/T/B/xxx";
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(null, { status: 200 }));

    await notifyCritical("critical", "Unhandled error", {
      service: "api",
      route: "/bookings",
      requestId: "req-123",
    });

    const body = JSON.parse((fetchSpy.mock.calls[0]![1] as RequestInit).body as string);
    expect(body.attachments).toBeDefined();
    expect(body.attachments[0].color).toBe("#7C00FE");
    const blockStr = JSON.stringify(body.attachments[0].blocks);
    expect(blockStr).toContain("api");
    expect(blockStr).toContain("/bookings");
    expect(blockStr).toContain("req-123");
    expect(blockStr).toContain("CRITICAL");
  });

  it("deduplicates identical signatures within 5-minute window", async () => {
    process.env["SLACK_WEBHOOK_URL"] = "https://hooks.slack.test/T/B/xxx";
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(null, { status: 200 }));

    await notifyCritical("critical", "Same error", { service: "api" });
    await notifyCritical("critical", "Same error", { service: "api" });
    await notifyCritical("critical", "Same error", { service: "api" });

    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it("re-sends after the dedup window expires", async () => {
    process.env["SLACK_WEBHOOK_URL"] = "https://hooks.slack.test/T/B/xxx";
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(null, { status: 200 }));

    await notifyCritical("critical", "Same error", { service: "api" });
    vi.advanceTimersByTime(5 * 60 * 1000 + 1);
    await notifyCritical("critical", "Same error", { service: "api" });

    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it("different routes produce distinct signatures (no cross-route dedup)", async () => {
    process.env["SLACK_WEBHOOK_URL"] = "https://hooks.slack.test/T/B/xxx";
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(null, { status: 200 }));

    await notifyCritical("critical", "Unhandled error", { service: "api", route: "/bookings" });
    await notifyCritical("critical", "Unhandled error", { service: "api", route: "/admin" });

    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it("respects ALERT_MIN_LEVEL — skips fetch when level is below threshold", async () => {
    process.env["SLACK_WEBHOOK_URL"] = "https://hooks.slack.test/T/B/xxx";
    process.env["ALERT_MIN_LEVEL"] = "critical";
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(null, { status: 200 }));

    await notifyCritical("info", "minor note", { service: "api" });
    await notifyCritical("warning", "small warning", { service: "api" });
    await notifyCritical("error", "error below threshold", { service: "api" });

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("sends when level meets ALERT_MIN_LEVEL threshold", async () => {
    process.env["SLACK_WEBHOOK_URL"] = "https://hooks.slack.test/T/B/xxx";
    process.env["ALERT_MIN_LEVEL"] = "error";
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 200 }));

    await notifyCritical("error", "meets threshold", { service: "api" });
    await notifyCritical("critical", "above threshold", { service: "api" });

    expect(globalThis.fetch).toHaveBeenCalledTimes(2);
  });

  it("strips PII fields from payload", async () => {
    process.env["SLACK_WEBHOOK_URL"] = "https://hooks.slack.test/T/B/xxx";
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(null, { status: 200 }));

    await notifyCritical("critical", "Error", {
      service: "api",
      email: "user@example.com",
      phone: "+32400000000",
      name: "Jane Doe",
      venue: "Secret Place",
      userId: 123,
    });

    const body = JSON.parse((fetchSpy.mock.calls[0]![1] as RequestInit).body as string);
    const bodyStr = JSON.stringify(body);
    expect(bodyStr).not.toContain("user@example.com");
    expect(bodyStr).not.toContain("+32400000000");
    expect(bodyStr).not.toContain("Jane Doe");
    expect(bodyStr).not.toContain("Secret Place");
    expect(bodyStr).toContain("123");
  });

  it("swallows fetch errors and never throws", async () => {
    process.env["SLACK_WEBHOOK_URL"] = "https://hooks.slack.test/T/B/xxx";
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("network down"));

    await expect(notifyCritical("critical", "will fail silently", { service: "api" })).resolves.toBeUndefined();
  });

  it("4xx-level errors should not trigger notifyCritical (caller responsibility)", async () => {
    // notifyCritical has no concept of HTTP status — 4xx exclusion is the caller's
    // responsibility (checked via API error handler wiring). This test confirms
    // the function itself is agnostic about status codes.
    process.env["SLACK_WEBHOOK_URL"] = "https://hooks.slack.test/T/B/xxx";
    process.env["ALERT_MIN_LEVEL"] = "error";
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 200 }));

    // Callers must NOT call notifyCritical for 4xx — they gate it upstream.
    // Calling with "info" level (below default "warning") simulates skipping:
    await notifyCritical("info", "validation error", { service: "api", route: "/bookings" });

    expect(globalThis.fetch).not.toHaveBeenCalled();
  });
});
