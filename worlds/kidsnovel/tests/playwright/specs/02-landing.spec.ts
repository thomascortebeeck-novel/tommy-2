import { test, expect } from '@playwright/test';

test.describe('Landing page', () => {

  test('renders hero and key sections', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });

    await page.goto('/', { waitUntil: 'networkidle' });

    // Hero section
    await expect(page.getByRole('img', { name: /kidsnovel/i }).first()).toBeVisible();

    // Pricing section — at least one token package visible
    await expect(page.locator('text=/token/i').first()).toBeVisible();

    // Get Started CTA exists
    await expect(page.locator('button, a').filter({ hasText: /get started/i }).first()).toBeVisible();

    // No JS errors
    const fatal = errors.filter(e =>
      !e.includes('favicon') && !e.includes('analytics') &&
      !e.includes('fonts.gstatic.com') && !e.includes('CORS') && !e.includes('ERR_FAILED')
    );
    expect(fatal, `Console errors: ${fatal.join('; ')}`).toHaveLength(0);
  });

  test('auth/signin page loads', async ({ page }) => {
    await page.goto('/auth/signin');
    await expect(page.locator('#signin-email')).toBeVisible();
    await expect(page.locator('#signin-password')).toBeVisible();
    await expect(page.locator('form button[type="submit"]')).toBeVisible();
  });
});
