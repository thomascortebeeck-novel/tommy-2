import { test, expect } from '@playwright/test';
import { signIn } from '../fixtures/signIn';

test.describe('Authenticated session', () => {
  test.beforeEach(async ({ page }) => {
    await signIn(page);
  });

  test('home page accessible after sign in', async ({ page }) => {
    // signIn already navigated to /app/home — confirm we are there
    await expect(page).not.toHaveURL(/auth\/signin/);
    await expect(page).toHaveURL(/\/app\/home/);
  });

  test('protected route stays authenticated on reload', async ({ page }) => {
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForURL(url => !url.href.includes('/auth/signin'), { timeout: 10_000 });
    expect(page.url()).not.toContain('/auth/signin');
  });
});
