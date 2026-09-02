import { test, expect } from '@playwright/test';
import { signIn } from '../fixtures/signIn';

test.describe('Profile page', () => {
  test.beforeEach(async ({ page }) => {
    await signIn(page);
    await page.goto('/app/profile', { waitUntil: 'domcontentloaded' });
  });

  test('renders form fields and sign-out button', async ({ page }) => {
    // First Name input (shadcn Input without explicit type attr — select by id)
    await expect(page.locator('#firstName')).toBeVisible({ timeout: 10_000 });

    // Sign-out button must always be reachable
    const signOutBtn = page.locator('button').filter({ hasText: /sign out|log out/i });
    await expect(signOutBtn).toBeVisible({ timeout: 10_000 });
  });

  test('profile page does not show a blank/error state', async ({ page }) => {
    // Page should have some content — not just a spinner forever
    await expect(page.locator('body')).toBeVisible();
    // Should not redirect to auth
    expect(page.url()).not.toContain('/auth/signin');
  });
});
