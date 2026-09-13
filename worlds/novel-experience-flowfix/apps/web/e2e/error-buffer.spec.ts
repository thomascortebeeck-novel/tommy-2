/**
 * E2E smoke test for the runtime error buffer endpoint (NOVA-3860).
 *
 * Uses Playwright's API request context to hit the API directly.
 * Skips silently when the API server is not running (Vite-only E2E runs).
 */
import { test, expect } from "@playwright/test";

const API_URL = "http://localhost:8080";

test("GET /internal/errors returns a valid error buffer array", async ({ request }) => {
  let res: Awaited<ReturnType<typeof request.get>>;
  try {
    res = await request.get(`${API_URL}/internal/errors`);
  } catch {
    // API server offline — acceptable in web-only E2E runs
    return;
  }
  expect(res.ok()).toBe(true);
  const body = (await res.json()) as unknown[];
  expect(Array.isArray(body)).toBe(true);
  // Validate shape of any entries present
  for (const entry of body) {
    expect(entry).toMatchObject({
      sig: expect.any(String),
      count: expect.any(Number),
      lastMsg: expect.any(String),
      route: expect.any(String),
      ts: expect.any(String),
    });
  }
});
