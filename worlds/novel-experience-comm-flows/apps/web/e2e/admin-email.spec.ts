/**
 * E2E — admin email endpoints (NOVA-294).
 *
 * These tests exercise the API boundary for the two admin-triggered email
 * transitions. They use Playwright's `request` fixture (no browser) so they
 * run fast and require no UI state. A live API on VITE_API_BASE_URL (or
 * http://localhost:8080) is required; tests are auto-skipped when the API is
 * unreachable.
 *
 * Email sending is a no-op in these tests because the API runs with
 * EMAIL_PROVIDER=null / no RESEND_API_KEY in the test environment.
 */
import { test, expect } from "@playwright/test";

const API = process.env["VITE_API_BASE_URL"] ?? "http://localhost:8080";

test.describe("Admin email endpoints (NOVA-294)", () => {
  test.beforeAll(async ({ request }) => {
    // Skip entire suite when the API is not running.
    const res = await request.get(`${API}/healthz`).catch(() => null);
    test.skip(!res || res.status() !== 200, "API not reachable — skipping admin-email E2E");
  });

  test("GET /healthz is reachable and returns ok:true", async ({ request }) => {
    const res = await request.get(`${API}/healthz`);
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ ok: true, service: "api" });
  });

  test("GET /admin/check returns 401 without auth token", async ({ request }) => {
    // Confirms the admin gate is active; email endpoints sit behind this same gate.
    const res = await request.get(`${API}/admin/check`);
    expect(res.status()).toBe(401);
  });

  test("POST /admin/bookings/:id/request-availability returns 401 without auth", async ({ request }) => {
    const res = await request.post(`${API}/admin/bookings/1/request-availability`);
    expect(res.status()).toBe(401);
  });

  test("POST /admin/bookings/:id/send-confirmation returns 401 without auth", async ({ request }) => {
    const res = await request.post(`${API}/admin/bookings/1/send-confirmation`);
    expect(res.status()).toBe(401);
  });
});
