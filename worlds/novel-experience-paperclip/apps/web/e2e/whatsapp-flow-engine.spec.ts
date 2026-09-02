/**
 * E2E smoke tests for the WhatsApp flow engine — NOVA-299.
 *
 * This is a backend-only feature (worker routes). The Playwright tests use
 * `request` (API context) to verify the two new worker endpoints are wired,
 * authenticated, and schema-validated correctly.
 *
 * Live-worker tests are gated behind RUN_WORKER_TESTS=1 (same pattern as
 * flow.db.test.ts) so the suite stays green without a running worker.
 * The remaining tests verify the admin page does not visually regress.
 */
import { test, expect } from "@playwright/test";
import { stubApi } from "./helpers";

const WORKER_URL = process.env["WORKER_URL"] ?? "http://localhost:8081";
const WORKER_SECRET = process.env["WORKER_SECRET"] ?? "novel-dev-worker-secret-2026";
const RUN_WORKER_TESTS = process.env["RUN_WORKER_TESTS"] === "1";

// ── Live-worker smoke tests (gated) ───────────────────────────────────────────

test.describe("Worker flow engine routes (requires RUN_WORKER_TESTS=1)", () => {
  test.skip(!RUN_WORKER_TESTS, "Set RUN_WORKER_TESTS=1 to run against a live worker");

  test("POST /tasks/flow/trigger returns 401 without auth token", async ({ request }) => {
    const res = await request.post(`${WORKER_URL}/tasks/flow/trigger`, {
      data: {
        bookingId: 1,
        flowId: "00000000-0000-0000-0000-000000000001",
        toPhone: "+32495000000",
        lang: "nl",
      },
    });
    expect(res.status()).toBe(401);
  });

  test("POST /tasks/flow/trigger returns 422 for invalid body (missing flowId)", async ({ request }) => {
    const res = await request.post(`${WORKER_URL}/tasks/flow/trigger`, {
      headers: { "X-Worker-Token": WORKER_SECRET },
      data: { bookingId: 1, toPhone: "+32495000000", lang: "nl" },
    });
    expect(res.status()).toBe(422);
  });

  test("POST /tasks/flow/trigger accepts valid body (route is wired)", async ({ request }) => {
    const res = await request.post(`${WORKER_URL}/tasks/flow/trigger`, {
      headers: { "X-Worker-Token": WORKER_SECRET },
      data: {
        bookingId: 999999,
        flowId: "00000000-0000-0000-0000-000000000001",
        toPhone: "+32495000000",
        lang: "nl",
      },
    });
    // 200 (flow not found → started:false) or 500 (no live DB) — never 401/422
    expect([200, 500]).toContain(res.status());
  });

  test("POST /tasks/flow/advance returns 401 without auth token", async ({ request }) => {
    const res = await request.post(`${WORKER_URL}/tasks/flow/advance`, {
      data: { bookingId: 1, toPhone: "+32495000000", lang: "nl" },
    });
    expect(res.status()).toBe(401);
  });

  test("POST /tasks/flow/advance returns 422 for missing bookingId", async ({ request }) => {
    const res = await request.post(`${WORKER_URL}/tasks/flow/advance`, {
      headers: { "X-Worker-Token": WORKER_SECRET },
      data: { toPhone: "+32495000000", lang: "nl" },
    });
    expect(res.status()).toBe(422);
  });

  test("POST /tasks/flow/advance accepts valid body with button reply", async ({ request }) => {
    const res = await request.post(`${WORKER_URL}/tasks/flow/advance`, {
      headers: { "X-Worker-Token": WORKER_SECRET },
      data: {
        bookingId: 999999,
        toPhone: "+32495000000",
        lang: "nl",
        inboundButtonId: "yes",
      },
    });
    // 200 (advanced:false — no active state) or 500 (no live DB)
    expect([200, 500]).toContain(res.status());
    if (res.status() === 200) {
      const body = await res.json() as { ok: boolean; advanced: boolean };
      expect(body.ok).toBe(true);
    }
  });
});

// ── UI regression: admin page must not break ──────────────────────────────────

test.describe("Admin page regression after flow engine changes", () => {
  test("admin page loads for admin user after flow engine changes", async ({ page }) => {
    // Stub auth so we don't need real Firebase.
    await stubApi(page);

    await page.route("**/admin/check", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ isAdmin: true }),
      })
    );
    await page.route("**/admin/bookings", (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ bookings: [] }),
      });
    });

    await page.goto("/admin");

    // Admin console must mount without crashing.
    const root = page.locator("#root");
    await expect(root).not.toBeEmpty({ timeout: 5000 });
  });
});
