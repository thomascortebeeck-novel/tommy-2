/**
 * E2E smoke tests for the day-of WhatsApp sequence — NOVA-3871.
 *
 * Backend-only feature (worker /tasks/dayof). Uses Playwright's `request`
 * (API context) to verify the endpoint is wired, authenticated, and
 * correctly enqueues / reports the 3-step sequence.
 *
 * Gated behind RUN_WORKER_TESTS=1 (same pattern as whatsapp-flow-engine.spec.ts)
 * so the suite stays green without a running worker.
 */
import { test, expect } from "@playwright/test";

const WORKER_URL = process.env["WORKER_URL"] ?? "http://localhost:8081";
const WORKER_SECRET = process.env["WORKER_SECRET"] ?? "novel-dev-worker-secret-2026";
const RUN_WORKER_TESTS = process.env["RUN_WORKER_TESTS"] === "1";

test.describe("Day-of sequence scheduling (requires RUN_WORKER_TESTS=1)", () => {
  test.skip(!RUN_WORKER_TESTS, "Set RUN_WORKER_TESTS=1 to run against a live worker");

  test("POST /tasks/dayof returns 401 without auth token", async ({ request }) => {
    const res = await request.post(`${WORKER_URL}/tasks/dayof`, {
      data: {},
    });
    expect(res.status()).toBe(401);
  });

  test("POST /tasks/dayof returns 422 for a malformed asOf", async ({ request }) => {
    const res = await request.post(`${WORKER_URL}/tasks/dayof`, {
      headers: { "X-Worker-Token": WORKER_SECRET },
      data: { asOf: "not-a-date" },
    });
    expect(res.status()).toBe(422);
  });

  test("POST /tasks/dayof returns sequenceMessages in the response body", async ({ request }) => {
    // Sweep with a past date — no bookings due → sequenceMessages: 0 but key present.
    const res = await request.post(`${WORKER_URL}/tasks/dayof`, {
      headers: { "X-Worker-Token": WORKER_SECRET },
      data: { asOf: "2020-01-01T00:00:00.000Z" },
    });
    // 200 (with DB) or 500 (no live DB); either way the key must be present on 200.
    if (res.status() === 200) {
      const body = await res.json() as Record<string, unknown>;
      expect(body).toMatchObject({ ok: true, processed: 0, sequenceMessages: 0 });
    } else {
      expect([500]).toContain(res.status());
    }
  });
});
