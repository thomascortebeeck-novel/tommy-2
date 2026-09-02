import type { Page } from '@playwright/test';

/**
 * Signs in via the Firebase UI form. Works with any Playwright page.
 * Firebase stores auth in IndexedDB (SDK v11) so storageState can't capture it —
 * we re-authenticate in each test that needs it instead.
 */
export async function signIn(page: Page): Promise<void> {
  const email = process.env.PLAYWRIGHT_TEST_EMAIL;
  const password = process.env.PLAYWRIGHT_TEST_PASSWORD;
  if (!email || !password) throw new Error('PLAYWRIGHT_TEST_EMAIL and PLAYWRIGHT_TEST_PASSWORD must be set');

  await page.goto('/auth/signin');

  // Detect undeployed Firebase Hosting — gives a clear skip signal instead of a cryptic timeout
  const content = await page.content();
  if (content.includes('Site Not Found') || content.includes("haven't deployed")) {
    throw new Error('SITE_NOT_DEPLOYED: Firebase Hosting returned "Site Not Found" — environment is not deployed');
  }

  await page.locator('#signin-email').fill(email);
  await page.locator('#signin-password').fill(password);
  await page.locator('form button[type="submit"]').click();

  // Firebase does window.location.assign — wait for hard-navigation to complete
  await page.waitForURL('**/app/home', { timeout: 25_000 });

  // RouteGuard may redirect to onboarding when the test user has no profile
  // (common on dev environments where the DB is fresh). Complete the form so
  // all subsequent tests start from a ready-to-use home page.
  await page.waitForTimeout(800);
  if (page.url().includes('/app/onboarding')) {
    await page.locator('#onb-firstname').fill('Test');
    await page.locator('#onb-lastname').fill('User');
    await page.locator('#onb-gender').click();
    await page.locator('[role="option"]').filter({ hasText: /prefer not/i }).waitFor({ state: 'visible', timeout: 5_000 });
    await page.locator('[role="option"]').filter({ hasText: /prefer not/i }).click();
    const termsCheckbox = page.locator('button[role="checkbox"]').first();
    if (await termsCheckbox.isVisible({ timeout: 1_000 }).catch(() => false)) {
      await termsCheckbox.click();
    }
    await page.locator('form button[type="submit"]:not([disabled])').waitFor({ state: 'visible', timeout: 5_000 });
    await page.locator('form button[type="submit"]').click();
    await page.waitForURL('**/app/home', { timeout: 20_000 });
  }
}
