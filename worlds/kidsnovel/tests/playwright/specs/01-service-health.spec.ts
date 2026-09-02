import { test, expect } from '@playwright/test';

const GATEWAY = 'https://kidsnovel-gateway-633811229890.europe-west1.run.app';

// Service health checks run once — not per-environment (same backend for both)
test.describe('Service health', () => {
  test('gateway /health returns ok', async ({ request }) => {
    const resp = await request.get(`${GATEWAY}/health`);
    expect(resp.status()).toBe(200);
    const body = await resp.json();
    expect(body.status).toBe('ok');
    expect(body.service).toBeDefined();
  });

  test('character styles endpoint responds', async ({ request }) => {
    const resp = await request.get(`${GATEWAY}/api/characters/styles`);
    expect(resp.status()).toBe(200);
    const body = await resp.json();
    expect(Array.isArray(body)).toBe(true);
    expect(body.length).toBeGreaterThan(0);
  });

  test('public blog endpoint responds', async ({ request }) => {
    const resp = await request.get(`${GATEWAY}/api/admin/blog/public`);
    expect(resp.status()).toBe(200);
    const body = await resp.json();
    expect(Array.isArray(body)).toBe(true);
  });
});
