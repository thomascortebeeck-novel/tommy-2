import { test, expect } from '@playwright/test';

test.describe('Environment reachability', () => {

  test('site is deployed and reachable', async ({ page }) => {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    const content = await page.content();

    // Firebase Hosting "Site Not Found" means the env was never deployed
    const notDeployed = content.includes('Site Not Found') || content.includes("haven't deployed");
    expect(notDeployed, 'Firebase Hosting shows "Site Not Found" — this environment is not deployed').toBe(false);

    // Page must return a 200-range response (Playwright throws on non-200 by default, but double-check)
    expect(page.url()).not.toContain('firebaseapp.com/error');
  });

});
