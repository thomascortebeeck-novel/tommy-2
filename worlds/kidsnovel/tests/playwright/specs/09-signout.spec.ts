import { test, expect } from '@playwright/test';
import { signIn } from '../fixtures/signIn';

test.describe('Sign out', () => {
  test('sign out clears session and redirects away from app', async ({ page }) => {
    await signIn(page);
    await page.goto('/app/profile', { waitUntil: 'domcontentloaded' });

    const signOutBtn = page.locator('button').filter({ hasText: /sign out|log out/i });
    await expect(signOutBtn).toBeVisible({ timeout: 10_000 });
    await signOutBtn.click();

    // Should redirect away from /app/
    await page.waitForURL(url => !url.href.includes('/app/'), { timeout: 10_000 });
    expect(page.url()).not.toContain('/app/');
  });
});
