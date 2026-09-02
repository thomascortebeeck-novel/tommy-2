import { test, expect } from '@playwright/test';
import { signIn } from '../fixtures/signIn';

test.describe('Home dashboard', () => {
  test.beforeEach(async ({ page }) => {
    await signIn(page);
  });

  test('shows main heading on home page', async ({ page }) => {
    // Already on /app/home after signIn — verify any h1/h2 is visible
    await expect(page.locator('h1, h2').first()).toBeVisible({ timeout: 10_000 });
  });

  test('stories rail renders without error', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });

    await page.goto('/app/home', { waitUntil: 'domcontentloaded' });

    // Either stories exist or a create CTA is shown
    const storiesOrCta = page.locator('button, a').filter({ hasText: /story|create/i }).first();
    await expect(storiesOrCta).toBeVisible({ timeout: 10_000 });

    const fatal = errors.filter(e =>
      !e.includes('favicon') && !e.includes('analytics') && !e.includes('Non-Error') &&
      !e.includes('fonts.gstatic.com') && !e.includes('CORS') && !e.includes('ERR_FAILED')
    );
    expect(fatal, `Console errors: ${fatal.join('; ')}`).toHaveLength(0);
  });

  test('characters section renders without error', async ({ page }) => {
    await page.goto('/app/home', { waitUntil: 'domcontentloaded' });
    const charsOrCta = page.locator('button, a').filter({ hasText: /character|create/i }).first();
    await expect(charsOrCta).toBeVisible({ timeout: 10_000 });
  });
});
