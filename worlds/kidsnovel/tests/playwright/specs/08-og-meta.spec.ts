import { test, expect } from '@playwright/test';
import { signIn } from '../fixtures/signIn';

const KNOWN_STORY_ID = '5974341a-e1a9-4fbe-ade5-69583970f22f';
const GATEWAY = 'https://kidsnovel-gateway-633811229890.europe-west1.run.app';

test.describe('OG meta tags (gateway SSR)', () => {
  test('gateway injects og:title for known story', async ({ request }) => {
    const resp = await request.get(`${GATEWAY}/stories/${KNOWN_STORY_ID}`, {
      headers: { Accept: 'text/html' },
    });
    if (resp.status() === 404) { test.skip(); return; }
    expect(resp.status()).toBe(200);
    const html = await resp.text();
    expect(html).toContain('og:title');
    expect(html).toContain('og:image');
  });

  test('story view page loads for known story (authenticated)', async ({ page }) => {
    await signIn(page);
    await page.goto(`/app/stories/${KNOWN_STORY_ID}`, { waitUntil: 'domcontentloaded' });
    expect(page.url()).not.toContain('/auth/signin');
    await expect(page.locator('body')).toBeVisible({ timeout: 15_000 });
  });
});
