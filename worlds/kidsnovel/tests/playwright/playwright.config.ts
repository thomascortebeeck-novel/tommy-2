import { defineConfig, devices } from '@playwright/test';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PROD_URL = 'https://kidsnovel.com';
const DEV_URL = 'https://kidsnovel-dev.web.app';
const GATEWAY_URL = 'https://kidsnovel-gateway-633811229890.europe-west1.run.app';

const authFile = (env: string) => path.join(__dirname, `.auth/${env}.json`);

export default defineConfig({
  testDir: './specs',
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  timeout: 30_000,
  reporter: [
    ['html', { open: 'never', outputFolder: path.join(__dirname, '../../playwright-report') }],
    ['list'],
    ['json', { outputFile: path.join(__dirname, '../../playwright-results.json') }],
  ],
  use: {
    headless: true,
    screenshot: 'only-on-failure',
    video: 'off',
    trace: 'on-first-retry',
  },

  projects: [
    // ── Production tests ────────────────────────────────────────────────────
    // Firebase SDK v11 stores auth in IndexedDB (not localStorage), so
    // storageState cannot capture it. Auth-requiring tests sign in via the UI
    // in beforeEach using the signIn() helper in fixtures/signIn.ts.
    {
      name: 'prod',
      use: {
        ...devices['Desktop Chrome'],
        baseURL: PROD_URL,
      },
    },

    // ── Dev tests ───────────────────────────────────────────────────────────
    {
      name: 'dev',
      use: {
        ...devices['Desktop Chrome'],
        baseURL: DEV_URL,
      },
    },
  ],
});

export { GATEWAY_URL };
