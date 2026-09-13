/**
 * Unit tests for the server-side Slack alerter (NOVA-142).
 * Validates that:
 *  - console.error is always called (the guaranteed record)
 *  - fetch is NOT called when SLACK_WEBHOOK_URL is absent
 *  - fetch is called with POST + correct URL when SLACK_WEBHOOK_URL is set
 *  - fetch errors are swallowed (never throws)
 *  - meta JSON is appended to the log message
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { notifySlack } from "../lib/notifySlack.js";

describe("notifySlack", () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    delete process.env.SLACK_WEBHOOK_URL;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    delete process.env.SLACK_WEBHOOK_URL;
  });

  it("always console.errors the scoped message", async () => {
    await notifySlack("bookings", "capacity exceeded");
    expect(consoleErrorSpy).toHaveBeenCalledWith(
      expect.stringContaining("[api:bookings] capacity exceeded")
    );
  });

  it("appends serialised meta to the log message", async () => {
    await notifySlack("match", "no candidates", { bookingId: 99, reason: "geo" });
    expect(consoleErrorSpy).toHaveBeenCalledWith(
      expect.stringContaining('{"bookingId":99,"reason":"geo"}')
    );
  });

  it("does not call fetch when SLACK_WEBHOOK_URL is absent", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    await notifySlack("scope", "msg");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("POSTs to the webhook URL when SLACK_WEBHOOK_URL is set", async () => {
    process.env.SLACK_WEBHOOK_URL = "https://hooks.slack.test/services/T00/B00/xxx";
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 200 }));

    await notifySlack("api", "test alert");

    expect(globalThis.fetch).toHaveBeenCalledWith(
      "https://hooks.slack.test/services/T00/B00/xxx",
      expect.objectContaining({ method: "POST" })
    );
  });

  it("sends JSON body with the formatted text", async () => {
    process.env.SLACK_WEBHOOK_URL = "https://hooks.slack.test/T00/xxx";
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(null, { status: 200 }));

    await notifySlack("worker", "something failed");

    const body = JSON.parse((fetchSpy.mock.calls[0]![1]! as RequestInit).body as string);
    expect(body.text).toContain("[api:worker] something failed");
  });

  it("swallows fetch errors and resolves without throwing", async () => {
    process.env.SLACK_WEBHOOK_URL = "https://hooks.slack.test/T00/xxx";
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("network down"));

    await expect(notifySlack("scope", "will fail silently")).resolves.toBeUndefined();
  });
});
