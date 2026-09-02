import { test, expect } from '@playwright/test';

test.describe('Blog', () => {

  test('blog listing loads', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });

    await page.goto('/blog', { waitUntil: 'networkidle' });

    // Either blog posts are shown, or a placeholder is shown — page must not 404
    expect(page.url()).not.toContain('/404');
    await expect(page.locator('body')).toBeVisible();

    const fatal = errors.filter(e =>
      !e.includes('favicon') && !e.includes('analytics') &&
      !e.includes('fonts.gstatic.com') && !e.includes('CORS') && !e.includes('ERR_FAILED')
    );
    expect(fatal, `Console errors: ${fatal.join('; ')}`).toHaveLength(0);
  });
});
