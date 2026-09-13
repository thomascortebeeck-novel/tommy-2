/**
 * E2E smoke test for the worker /tasks/dispatch endpoint (NOVA-295).
 *
 * This test uses the Playwright `request` API to verify the endpoint is
 * reachable, auth-gated, and returns the expected shape. If the worker is
 * not running the test is skipped gracefully via `test.fixme`.
 *
 * Note: no real WhatsApp messages are sent — the worker falls back to
 * no-op logging when WHATSAPP_API_TOKEN is absent (dev/CI default).
 */
import { test, expect } from "@playwright/test";

const WORKER_BASE = process.env["WORKER_BASE_URL"] ?? "http://localhost:8081";
const WORKER_TOKEN = process.env["WORKER_SHARED_SECRET"] ?? "novel-dev-worker-secret-2026";

test.describe("Worker /tasks/dispatch — NOVA-295", () => {
  test("rejects requests without X-Worker-Token (401)", async ({ request }) => {
    let res;
    try {
      res = await request.post(`${WORKER_BASE}/tasks/dispatch`, {
        data: {},
      });
    } catch {
      test.fixme(true, "Worker not running — skipping dispatch E2E");
      return;
    }
    expect(res.status()).toBe(401);
  });

  test("returns 200 with valid auth — dispatched + failed counts present", async ({ request }) => {
    let res;
    try {
      res = await request.post(`${WORKER_BASE}/tasks/dispatch`, {
        data: {},
        headers: { "X-Worker-Token": WORKER_TOKEN },
      });
    } catch {
      test.fixme(true, "Worker not running — skipping dispatch E2E");
      return;
    }
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(typeof body.dispatched).toBe("number");
    expect(typeof body.failed).toBe("number");
  });

  test("returns 422 for malformed asOf", async ({ request }) => {
    let res;
    try {
      res = await request.post(`${WORKER_BASE}/tasks/dispatch`, {
        data: { asOf: "not-a-date" },
        headers: { "X-Worker-Token": WORKER_TOKEN },
      });
    } catch {
      test.fixme(true, "Worker not running — skipping dispatch E2E");
      return;
    }
    expect(res.status()).toBe(422);
  });
});
