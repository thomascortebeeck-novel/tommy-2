import { test as setup, expect } from '@playwright/test';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

setup('authenticate', async ({ page, baseURL }) => {
  const env = baseURL?.includes('dev') ? 'dev' : 'prod';
  const authFile = path.join(__dirname, '..', `.auth/${env}.json`);
  fs.mkdirSync(path.dirname(authFile), { recursive: true });

  const email = process.env.PLAYWRIGHT_TEST_EMAIL;
  const password = process.env.PLAYWRIGHT_TEST_PASSWORD;
  if (!email || !password) throw new Error('PLAYWRIGHT_TEST_EMAIL and PLAYWRIGHT_TEST_PASSWORD must be set');

  await page.goto('/auth/signin');
  await page.locator('#signin-email').fill(email);
  await page.locator('#signin-password').fill(password);
  await page.locator('form button[type="submit"]').click();

  // Firebase does a hard window.location.assign so we wait for navigation
  await page.waitForURL('**/app/home', { timeout: 20_000 });
  await expect(page.locator('h1, h2').first()).toBeVisible({ timeout: 10_000 });

  await page.context().storageState({ path: authFile });
  console.log(`[auth-setup:${env}] saved storage state → ${authFile}`);
});
