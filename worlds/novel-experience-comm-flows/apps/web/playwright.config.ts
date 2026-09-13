import { defineConfig, devices } from "@playwright/test";

/**
 * Playwright E2E config for the booking funnel (NOVA-21).
 *
 * The app is served by Vite in `e2e` mode (`.env.e2e` → `VITE_E2E=true`), which
 * activates the in-app test seam (fake auth + harness-driven realtime read).
 * REST calls are stubbed per-test at the network boundary via `page.route`.
 *
 * Traces, screenshots and video are retained on failure for CI debugging.
 *
 * Visual-regression snapshots (NOVA-30) live in `visual.spec.ts` and run as their
 * own `visual` project so the deterministic functional suite (`chromium`) never
 * depends on committed pixel baselines. Baselines are OS-specific (named per
 * `{platform}`) and MUST be generated on Linux to match CI — see
 * `e2e/VISUAL-SNAPSHOTS.md` for the update workflow.
 */
const PORT = 4173;
const isCI = !!process.env.CI;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 2 : 0,
  workers: isCI ? 2 : undefined,
  reporter: isCI
    ? [["github"], ["html", { open: "never" }]]
    : [["list"], ["html", { open: "never" }]],
  // Stable, platform-tagged baseline location (kept out of the noisy spec folder).
  snapshotPathTemplate: "{testDir}/__screenshots__/{testFileName}/{arg}-{projectName}{-platform}{ext}",
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
  },
  // Snapshot comparison defaults: freeze animations to the final frame and allow a
  // small per-pixel + total tolerance so sub-pixel font antialiasing across CI runs
  // doesn't cause false diffs, while a real layout/token regression still trips.
  expect: {
    toHaveScreenshot: {
      animations: "disabled",
      caret: "hide",
      scale: "css",
      threshold: 0.2,
      maxDiffPixelRatio: 0.02,
    },
  },
  projects: [
    {
      name: "chromium",
      // Deterministic functional + a11y suites only — never the pixel baselines.
      testIgnore: /visual\.spec\.ts/,
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "visual",
      testMatch: /visual\.spec\.ts/,
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: {
    command: `pnpm exec vite --mode e2e --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !isCI,
    timeout: 120_000,
  },
});
