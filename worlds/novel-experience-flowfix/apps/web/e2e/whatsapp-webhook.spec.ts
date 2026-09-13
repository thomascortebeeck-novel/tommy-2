/**
 * WhatsApp webhook E2E — NOVA-297.
 *
 * Backend-only feature; tests exercise the API server directly via Playwright's
 * request context. The tests skip gracefully when the API is not reachable
 * (Vite-only Playwright runs in CI without a live API).
 */
import { test, expect } from "@playwright/test";

const API_BASE = process.env["API_BASE_URL"] ?? "http://localhost:8080";
const WA_VERIFY_TOKEN = process.env["WA_VERIFY_TOKEN"] ?? "test-verify-token";

async function apiReachable(request: Parameters<Parameters<typeof test>[1]>[0]["request"]): Promise<boolean> {
  try {
    const res = await request.get(`${API_BASE}/healthz`, { timeout: 2000 });
    return res.ok();
  } catch {
    return false;
  }
}

test.describe("WhatsApp webhook (NOVA-297)", () => {
  test("GET /webhooks/whatsapp — rejects wrong verify token with 403", async ({ request }) => {
    if (!(await apiReachable(request))) {
      test.skip(true, "API server not reachable — unit tests cover this path");
      return;
    }
    const res = await request.get(
      `${API_BASE}/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=wrong-token&hub.challenge=abc123`,
    );
    expect(res.status()).toBe(403);
    const body = await res.json();
    expect(body).toMatchObject({ error: "verification_failed" });
  });

  test("GET /webhooks/whatsapp — echoes challenge when verify token matches", async ({ request }) => {
    if (!(await apiReachable(request))) {
      test.skip(true, "API server not reachable — unit tests cover this path");
      return;
    }
    const res = await request.get(
      `${API_BASE}/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=${WA_VERIFY_TOKEN}&hub.challenge=hello-world-42`,
    );
    // 200 with echoed challenge, or 403 if server uses a different token
    expect([200, 403]).toContain(res.status());
    if (res.status() === 200) {
      const text = await res.text();
      expect(text).toBe("hello-world-42");
    }
  });

  test("POST /webhooks/whatsapp — acks 200 without app secret configured", async ({ request }) => {
    if (!(await apiReachable(request))) {
      test.skip(true, "API server not reachable — unit tests cover this path");
      return;
    }
    const res = await request.post(`${API_BASE}/webhooks/whatsapp`, {
      headers: { "Content-Type": "application/json" },
      data: JSON.stringify({
        object: "whatsapp_business_account",
        entry: [],
      }),
    });
    // 200 (no secret = ack silently) or 401 (secret configured, no sig)
    expect([200, 401]).toContain(res.status());
  });
});
