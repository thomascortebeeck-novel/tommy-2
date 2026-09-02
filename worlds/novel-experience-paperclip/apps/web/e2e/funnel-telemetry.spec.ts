/**
 * Funnel telemetry E2E (NOVA-252).
 *
 * Verifies that the pluggable telemetry emitter fires the expected console
 * events as the user moves through the mandatory onboarding quiz — the
 * one-and-only taste quiz since the standalone /quiz page was removed
 * (2026-07-07). The default sink (console.log "[telemetry] <eventType>") makes
 * these observable in Playwright without any additional API surface.
 *
 * These tests run against the dev server (E2E mode); the API stub in helpers
 * ensures POST /quiz returns 201 so quiz_completed fires.
 */
import { test, expect } from "@playwright/test";
import { gotoOnboarding, completeOnboarding, seedCookieConsent } from "./helpers";

const EN = { next: "Next →", finish: "See my matches ✨" };
const NL = { next: "Volgende →", finish: "Toon mijn matches ✨" };

test.describe("funnel telemetry — onboarding quiz (NOVA-252)", () => {
  // The fixed cookie banner overlays the bottom nav — pre-accept it so
  // "Next"/finish clicks are never intercepted.
  test.beforeEach(async ({ page }) => {
    await seedCookieConsent(page);
  });

  test("quiz_started event is logged on onboarding mount", async ({ page }) => {
    const logged: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "log" && msg.text().includes("[telemetry]")) {
        logged.push(msg.text());
      }
    });

    await gotoOnboarding(page, "en");

    await expect
      .poll(() => logged.some((m) => m.includes("quiz_started")), {
        message: "expected quiz_started telemetry event logged on mount",
        timeout: 5_000,
      })
      .toBe(true);
  });

  test("quiz_completed event is logged after successful onboarding submit", async ({ page }) => {
    const logged: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "log" && msg.text().includes("[telemetry]")) {
        logged.push(msg.text());
      }
    });

    await gotoOnboarding(page, "en");
    await completeOnboarding(page, EN);

    await expect
      .poll(() => logged.some((m) => m.includes("quiz_completed")), {
        message: "expected quiz_completed telemetry event after submit",
        timeout: 8_000,
      })
      .toBe(true);
  });

  test("no telemetry errors are logged during the onboarding flow", async ({ page }) => {
    const errors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error" && msg.text().includes("[telemetry]")) {
        errors.push(msg.text());
      }
    });

    await gotoOnboarding(page, "nl");
    await completeOnboarding(page, NL);

    // Give the async submit a moment to settle.
    await page.waitForTimeout(1_000);
    expect(errors).toHaveLength(0);
  });
});
